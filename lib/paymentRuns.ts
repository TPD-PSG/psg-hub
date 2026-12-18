// Payment runs (6 Dec 2026): Finance picks approved supplier invoices to pay together, marks them all
// paid in one go (a bank payment on each), then checks and sends a remittance email to each supplier.
import { recordPayment } from "@/lib/invoicePayments";
import { logInvoice } from "@/lib/invoiceHistory";
import { prisma } from "@/lib/prisma";
import { settle, invoiceSettings } from "@/lib/salesInvoices";
import { banksFor } from "@/lib/supplierBank";
import { amountFor, askFromCutoff, bySupplier, cutoffFor, dueBy, groupKey, leftOutOf, londonDate, payDayFor, r2, remittanceEmail, weeklyFridays, type RunLine } from "@/lib/paymentRunCore";
import { BANK_HOLIDAYS } from "@/lib/leave";
import { loadRules, approversFor } from "@/lib/approvalLimits";
import { approvalOutcome, money } from "@/lib/approvalLimitsCore";
import { notify } from "@/lib/clientPortal";

const INV_SELECT = {
  id: true, party: true, reference: true, issueDate: true, dueDate: true, netAmount: true, vatAmount: true, paidAmount: true, status: true,
  supplierId: true, entityId: true, approval: true,
  supplier: { select: { email: true } },
  emailedInvoice: { select: { fromAddress: true } },
} as const;
type Inv = { id: number; party: string; reference: string | null; issueDate: Date | null; dueDate: Date | null; netAmount: number; vatAmount: number; paidAmount: number; status: string; supplierId: number | null; supplier: { email: string | null } | null; emailedInvoice: { fromAddress: string | null } | null };

export const leftOn = (i: { netAmount: number; vatAmount: number; paidAmount: number; status: string }) =>
  i.status === "paid" ? 0 : r2(Math.max(0, i.netAmount + i.vatAmount - (i.paidAmount ?? 0)));
// Where the remittance goes: the supplier's email, else the address their invoice came from
const emailOf = (i: Inv) => i.supplier?.email?.trim() || i.emailedInvoice?.fromAddress?.trim() || null;
const lineOf = (i: Inv, amount: number): RunLine => ({ invoiceId: i.id, supplierId: i.supplierId, party: i.party, reference: i.reference, issueDate: i.issueDate, dueDate: i.dueDate, amount, email: emailOf(i) });

/**
 * The bank accounts runs are paid from (6 Dec 2026): each company that holds its own account, with the
 * companies that share it (Cash flow › Shared bank accounts). A run is paid from ONE account, so TWS,
 * with its own account, always gets its own run, while PSG, Rental/Crew and PSG Apps share one.
 */
export async function bankAccounts() {
  const ents = await prisma.entity.findMany({ where: { archived: false }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, shortName: true, bankWithId: true } });
  const holders = ents.filter(e => !e.bankWithId || !ents.some(x => x.id === e.bankWithId));
  return holders.map(h => ({ id: h.id, name: h.name, shortName: h.shortName, companies: ents.filter(e => e.id === h.id || e.bankWithId === h.id).map(e => ({ id: e.id, name: e.name })) }));
}
/** The account a company pays from (its own, or the one it shares), and every company on it. */
export async function bankGroup(entityId: number) {
  const accounts = await bankAccounts();
  return accounts.find(a => a.companies.some(c => c.id === entityId)) ?? null;
}

/** Approved supplier invoices with something left to pay, for companies paid from this bank account, not already on a draft run. */
export async function candidates(entityId: number | null, payOn: Date) {
  const group = entityId ? await bankGroup(entityId) : null;
  const onDraft = (await prisma.paymentRunItem.findMany({ where: { run: { status: "draft" } }, select: { invoiceId: true } })).map(x => x.invoiceId);
  const base = { type: "purchase", kind: "invoice", status: { notIn: ["paid", "void"] } };
  const sum = (a: { _count: number; _sum: { netAmount: number | null; vatAmount: number | null; paidAmount: number | null } }) =>
    ({ count: a._count, total: r2((a._sum.netAmount ?? 0) + (a._sum.vatAmount ?? 0) - (a._sum.paidAmount ?? 0)) });
  const mine = group ? { entityId: { in: group.companies.map(c => c.id) } } : null;
  const [rows, waiting, noCompany] = await Promise.all([
    mine ? prisma.companyInvoice.findMany({ where: { ...base, ...mine, approval: "approved", id: { notIn: onDraft } }, select: INV_SELECT, orderBy: [{ dueDate: "asc" }, { id: "asc" }], take: 1000 }) : Promise.resolve([]),
    mine ? prisma.companyInvoice.aggregate({ where: { ...base, ...mine, approval: { in: ["waiting", "queried"] } }, _count: true, _sum: { netAmount: true, vatAmount: true, paidAmount: true } }) : Promise.resolve(null),
    // Approved but with no company set: they can't go on any run until someone says which company they're for
    prisma.companyInvoice.aggregate({ where: { ...base, entityId: null, approval: "approved" }, _count: true, _sum: { netAmount: true, vatAmount: true, paidAmount: true } }),
  ]);
  const lines = rows.map(i => ({ ...lineOf(i, leftOn(i)), due: dueBy(i.dueDate, payOn) })).filter(l => l.amount > 0);
  return {
    account: group, lines,
    waiting: waiting ? sum(waiting) : { count: 0, total: 0 },
    noCompany: sum(noCompany),
  };
}

/** Checks a list of { invoiceId, amount } can go on a run: approved, unpaid, not on another draft. */
export async function checkItems(items: { invoiceId: number; amount?: number | null }[], entityId: number | null, runId: number | null) {
  // Every run is paid from one bank account, so it never mixes companies with different accounts (e.g. TWS and PSG)
  const group = entityId ? await bankGroup(entityId) : null;
  if (!group) return { error: "Pick which bank account this run is paid from" };
  const inGroup = new Set(group.companies.map(c => c.id));
  const ids = [...new Set(items.map(i => i.invoiceId))];
  if (!ids.length) return { error: "Pick at least one invoice to pay" };
  if (ids.length > 500) return { error: "That's too many for one run" };
  const invs = await prisma.companyInvoice.findMany({ where: { id: { in: ids } }, select: { ...INV_SELECT, type: true, kind: true, status: true } });
  if (invs.length !== ids.length) return { error: "One of those invoices has gone" };
  for (const i of invs) {
    if (i.status === "void") return { error: `${i.party}'s ${i.reference ?? "invoice"} has been voided` };
    if (i.type !== "purchase" || i.kind !== "invoice") return { error: `${i.party}'s ${i.reference ?? "invoice"} isn't a supplier invoice` };
    if (i.approval !== "approved") return { error: `${i.party}'s ${i.reference ?? "invoice"} hasn't been approved yet` };
    if (leftOn(i) <= 0) return { error: `${i.party}'s ${i.reference ?? "invoice"} is already paid` };
    if (!i.entityId) return { error: `${i.party}'s ${i.reference ?? "invoice"} has no company set: say which company it's for before paying it` };
    if (!inGroup.has(i.entityId)) return { error: `${i.party}'s ${i.reference ?? "invoice"} is paid from a different bank account: it needs its own run` };
  }
  const clash = await prisma.paymentRunItem.findFirst({ where: { invoiceId: { in: ids }, run: { status: "draft", ...(runId ? { id: { not: runId } } : {}) } }, select: { run: { select: { number: true, code: true } }, invoice: { select: { party: true, reference: true } } } });
  if (clash) return { error: `${clash.invoice.party}'s ${clash.invoice.reference ?? "invoice"} is already on payment run ${clash.run.code ?? clash.run.number}` };
  const want = new Map(items.map(i => [i.invoiceId, i.amount]));
  const out = invs.map(i => ({ invoiceId: i.id, amount: amountFor(want.get(i.id) ?? null, leftOn(i)) }));
  if (out.some(o => o.amount <= 0)) return { error: "Each invoice needs an amount to pay" };
  return { items: out };
}

/** One run, grouped by supplier, with each supplier's remittance ready to check. */
export async function loadRun(id: number) {
  const run = await prisma.paymentRun.findUnique({
    where: { id },
    include: {
      entity: { select: { id: true, name: true } },
      createdBy: { select: { name: true } }, paidBy: { select: { name: true } },
      items: { include: { invoice: { select: INV_SELECT } } },
      // Kept copies (18 Dec 2026): what went to each supplier, and each Wise file made
      remittanceCopies: { orderBy: { sentAt: "desc" }, select: { id: true, groupKey: true, number: true, rebuilt: true, sentTo: true, subject: true, body: true, auto: true, sentById: true, sentAt: true } },
      wiseFiles: { orderBy: { madeAt: "desc" }, select: { id: true, fileName: true, payments: true, total: true, madeById: true, madeAt: true } },
    },
  });
  if (!run) return null;
  const company = run.entity?.name ?? (await invoiceSettings()).from.name;
  // Each supplier's bank details, masked: in full only in the Wise file and the bank details form
  const banks = await banksFor([...new Set(run.items.map(it => it.invoice.supplierId).filter((x): x is number => !!x))]);
  const groups = bySupplier(run.items.map(it => lineOf(it.invoice, it.amount))).map(g => {
    const its = run.items.filter(it => groupKey({ supplierId: it.invoice.supplierId, party: it.invoice.party }) === g.key);
    const sent = its.find(it => it.remittanceSentAt);
    return {
      ...g,
      lines: g.lines.map(l => {
        const it = its.find(x => x.invoiceId === l.invoiceId)!;
        return { ...l, left: leftOn(it.invoice), paid: !!it.paymentId, status: it.invoice.status };
      }),
      remittance: { ...remittanceEmail(g, run.payOn, company), sentAt: sent?.remittanceSentAt ?? null, sentTo: sent?.remittanceTo ?? null,
        copies: run.remittanceCopies.filter(c => c.groupKey === g.key).map(c => ({ id: c.id, number: c.number, rebuilt: c.rebuilt, sentTo: c.sentTo, subject: c.subject, body: c.body, auto: c.auto, sentAt: c.sentAt })) },
      bank: g.supplierId ? banks.get(g.supplierId) ?? null : null, // account number masked
    };
  });
  const total = r2(run.items.reduce((s, it) => s + it.amount, 0));
  const names = await prisma.user.findMany({ where: { id: { in: [run.approvedById, run.wiseById, ...run.wiseFiles.map(w => w.madeById)].filter((x): x is number => !!x) } }, select: { id: true, name: true } });
  const nameOf = (id: number | null) => names.find(n => n.id === id)?.name ?? null;
  // Who'd hold up the Wise file (13 Dec 2026): new or changed bank details nobody has checked by phone yet
  const holds = groups.filter(g => g.bank?.needsCheck).map(g => g.party);
  return {
    standing: run.standing, cutoffAt: run.cutoffAt, waiting: run.standing && run.status === "draft" ? await waitingForRun(run) : [],
    approvedBy: nameOf(run.approvedById), approvedAt: run.approvedAt, wiseAt: run.wiseAt, wiseBy: nameOf(run.wiseById), holds,
    remitDoneAt: run.remitDoneAt, remitHeldAt: run.remitHeldAt, // automatic remittances (18 Dec 2026)
    id: run.id, number: run.number, code: runName(run), status: run.status, payOn: run.payOn, note: run.note, entity: run.entity, company,
    createdBy: run.createdBy?.name ?? null, createdAt: run.createdAt, paidAt: run.paidAt, paidBy: run.paidBy?.name ?? null,
    count: run.items.length, total, groups,
    wiseFiles: run.wiseFiles.map(w => ({ id: w.id, fileName: w.fileName, payments: w.payments, total: w.total, madeAt: w.madeAt, madeBy: nameOf(w.madeById) })),
  };
}

/** Pays everything on a draft run: a bank payment on each invoice (never more than is left). */
export async function markPaid(runId: number, userId: number) {
  const run = await prisma.paymentRun.findUnique({ where: { id: runId }, include: { items: { include: { invoice: { select: INV_SELECT } } } } });
  if (!run) return { error: "Not found", status: 404 };
  if (run.status !== "draft") return { error: "This run has already been paid", status: 409 };
  if (!run.approvedAt) return { error: "It needs approving before it's paid", status: 409 };
  // One bank account per run: a run that mixes them (or says none) can't be paid as it stands
  const group = run.entityId ? await bankGroup(run.entityId) : null;
  if (!group) return { error: "This run doesn't say which bank account pays it: delete it and make it again", status: 409 };
  const bad = run.items.find(it => !it.invoice.entityId || !group.companies.some(c => c.id === it.invoice.entityId));
  if (bad) return { error: `${bad.invoice.party}'s ${bad.invoice.reference ?? "invoice"} is paid from a different bank account: take it off this run`, status: 409 };
  // Claim the run first, so two clicks can't pay it twice
  const claimed = await prisma.paymentRun.updateMany({ where: { id: runId, status: "draft", approvedAt: { not: null } }, data: { status: "paid", paidAt: new Date(), paidById: userId } });
  if (!claimed.count) return { error: "This run has already been paid", status: 409 };
  const skipped: string[] = [];
  for (const it of run.items) {
    // What's left as it is now (a payment may have been recorded since the run was read), recorded once
    let p = null, amount = 0;
    for (let tries = 0; tries < 3 && !p; tries++) {
      const now = tries ? await prisma.companyInvoice.findUnique({ where: { id: it.invoiceId }, select: INV_SELECT }) : it.invoice;
      if (!now) break;
      amount = amountFor(it.amount, leftOn(now));
      if (amount <= 0) break;
      p = await recordPayment(it.invoiceId, now.paidAmount, { amount, paidOn: run.payOn, method: "bank", note: `Payment run ${runName(run)}`, byId: userId });
    }
    if (!p) { skipped.push(`${it.invoice.party} ${it.invoice.reference ?? ""}`.trim()); continue; }
    await prisma.paymentRunItem.update({ where: { id: it.id }, data: { paymentId: p.id, amount } });
    await settle(it.invoiceId);
    await logInvoice(it.invoiceId, "run", userId, { detail: `Paid £${amount.toFixed(2)} on payment run ${runName(run)}` });
  }
  return { skipped };
}

export async function nextRunNumber() {
  const last = await prisma.paymentRun.findFirst({ orderBy: { number: "desc" }, select: { number: true } });
  return (last?.number ?? 0) + 1;
}

/** "PSG", "TWS": a company's code for its runs (its short name, else its initials). */
export const runPrefix = (e: { name: string; shortName: string | null } | null) =>
  (e?.shortName?.trim() || (e?.name ?? "Run").split(/\s+/).filter(w => /^[A-Za-z]/.test(w) && !/^(the|and|of|limited|ltd)$/i.test(w)).map(w => w[0]).join("") || "RUN").toUpperCase().slice(0, 8);

/** The next "PSG 4" for the company holding a run's bank account (18 Dec 2026). */
export async function nextRunCode(entityId: number | null) {
  const [e, last] = await Promise.all([
    entityId ? prisma.entity.findUnique({ where: { id: entityId }, select: { name: true, shortName: true } }) : Promise.resolve(null),
    prisma.paymentRun.findFirst({ where: { entityId }, orderBy: { seq: "desc" }, select: { seq: true } }),
  ]);
  const seq = (last?.seq ?? 0) + 1;
  return { code: `${runPrefix(e)} ${seq}`, seq };
}

/** A run's name: "PSG 4", or the old plain number for a run from before codes. */
export const runName = (r: { code?: string | null; number: number }) => r.code || String(r.number);

/**
 * Approves a draft run (13 Dec 2026): someone other than its maker (unless they can pay alone), within
 * their approval limit for the run's total. Over their limit: refused, and the people whose limit covers it are told.
 */
export async function approveRun(runId: number, user: { id: number; role: string }) {
  const run = await prisma.paymentRun.findUnique({ where: { id: runId }, select: { id: true, number: true, code: true, standing: true, entityId: true, status: true, createdById: true, approvedAt: true, items: { select: { amount: true, invoice: { select: { party: true, reference: true, approval: true } } } } } });
  if (!run) return { error: "Not found", status: 404 } as const;
  if (run.status !== "draft") return { error: "This run has already been paid", status: 409 } as const;
  if (run.approvedAt) return { error: "It's already approved", status: 409 } as const;
  if (!run.items.length) return { error: "There's nothing on this run to pay yet", status: 409 } as const;
  const unapproved = run.items.find(i => i.invoice.approval !== "approved");
  if (unapproved) return { error: `${unapproved.invoice.party}'s ${unapproved.invoice.reference ?? "invoice"} needs approving again (it changed): approve it or take it off the run first`, status: 409 } as const;
  const total = r2(run.items.reduce((s, i) => s + i.amount, 0));
  const out = approvalOutcome(await loadRules(), user, total, { madeBy: run.createdById, what: "this run" });
  if (out.result === "refused") return { error: out.error, status: 403 } as const;
  if (out.result === "ok") {
    await askToApproveRun(run.id, [user.id]);
    return { error: `Payment run ${runName(run)} is ${money(total)}, over your approval limit of ${money(out.limit)}: we've asked someone whose limit covers it`, status: 403 } as const;
  }
  const done = await prisma.paymentRun.updateMany({ where: { id: run.id, status: "draft", approvedAt: null }, data: { approvedById: user.id, approvedAt: new Date() } });
  if (!done.count) return { error: "It's already approved", status: 409 } as const;
  await tellWiseReady(run.id).catch(() => {});
  return { ok: true } as const;
}

/** Asks the people whose limit covers a run (not its maker) to approve it. */
export async function askToApproveRun(runId: number, leaveOut: number[] = []) {
  const run = await prisma.paymentRun.findUnique({ where: { id: runId }, select: { number: true, code: true, standing: true, createdById: true, items: { select: { amount: true } } } });
  if (!run) return;
  const total = r2(run.items.reduce((s, i) => s + i.amount, 0));
  const ids = await approversFor(total, [run.createdById, ...leaveOut]);
  // Weekly runs (18 Dec 2026, Toby): asked on the Wednesday, so the Wise file can be made and scheduled that afternoon
  const body = run.standing
    ? "This week's run: please approve it this afternoon, so the Wise file can be made and scheduled in Wise today."
    : "Check who's being paid before the Wise file is made.";
  await notify(ids, { title: `Approve payment run ${runName(run)} · ${money(total)}`, body, link: "/finance?tab=payruns", kind: "invoice_approval" }).catch(() => {});
}

/** Once a run's approved, Finance are told the Wise file can be made and scheduled (18 Dec 2026). */
export async function tellWiseReady(runId: number) {
  const run = await prisma.paymentRun.findUnique({ where: { id: runId }, select: { number: true, code: true, payOn: true, approvedById: true, items: { select: { amount: true } } } });
  if (!run) return;
  const { financePeople } = await import("@/lib/purchaseApproval");
  const total = r2(run.items.reduce((s, i) => s + i.amount, 0));
  const day = new Date(run.payOn).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/London" });
  await notify((await financePeople()).filter(id => id !== run.approvedById), {
    title: `Payment run ${runName(run)} approved · ${money(total)}`,
    body: `Make the Wise file and schedule it in Wise for ${day}. Once it's paid, mark it paid: the remittances go to the suppliers by themselves on the pay day.`,
    link: "/finance?tab=payruns", kind: "invoice_approval",
  }).catch(() => {});
}

/** Takes a run's approval off (it changed, or an invoice on it did). */
export async function unapproveRuns(where: { runId?: number; invoiceId?: number }) {
  const runs = await prisma.paymentRun.findMany({
    where: { status: "draft", approvedAt: { not: null }, ...(where.runId ? { id: where.runId } : {}), ...(where.invoiceId ? { items: { some: { invoiceId: where.invoiceId } } } : {}) },
    select: { id: true },
  });
  if (!runs.length) return 0;
  await prisma.paymentRun.updateMany({ where: { id: { in: runs.map(r => r.id) } }, data: { approvedById: null, approvedAt: null } });
  return runs.length;
}

// ── Weekly runs (18 Dec 2026, Toby: "a payment run for PSG and TWS for every friday should be set up always…
// I'd like the system to automatically do that and then we approve a payment run") ──────────────────────
const WEEKLY_KEY = "payment_runs_weekly"; // JSON bank-account company ids with weekly runs (ticked for every account when it went live)

/** The bank accounts that get a run every Friday, each with whether it's ticked. */
export async function weeklyAccounts() {
  const [accounts, row] = await Promise.all([bankAccounts(), prisma.setting.findUnique({ where: { key: WEEKLY_KEY } })]);
  let ids: number[] = [];
  try { const v = row ? JSON.parse(row.value) : null; if (Array.isArray(v)) ids = v.filter((n): n is number => Number.isInteger(n)); } catch { /* unreadable: none ticked */ }
  return accounts.map(a => ({ ...a, weekly: ids.includes(a.id) }));
}
export async function setWeeklyAccounts(ids: number[]) {
  const value = JSON.stringify([...new Set(ids)]);
  await prisma.setting.upsert({ where: { key: WEEKLY_KEY }, create: { key: WEEKLY_KEY, value }, update: { value } });
}

/** When an invoice came in: the email it arrived on, else when it was put in the Hub. */
const inAt = (i: { createdAt: Date; emailedInvoice: { receivedAt: Date } | null }) => i.emailedInvoice?.receivedAt ?? i.createdAt;

/**
 * Keeps the weekly runs up to date (hourly, and when Payment runs opens):
 * - this Friday's and next Friday's run for each ticked bank account (a bank holiday Friday pays the day before);
 * - each one not yet approved takes every approved, unpaid invoice for that account that came in by its
 *   cut-off (Wednesday 12:00), isn't on another draft run and wasn't taken off it by Finance;
 * - on the Wednesday of the pay week, if it has something on it, the people who can approve it are asked (once);
 * - after its pay day, an unpaid weekly run with no Wise file made is cleared away, and what was on it goes on the next one.
 */
export async function keepWeeklyRuns(now = new Date()) {
  const today = londonDate(now);
  const out = { made: 0, added: 0, asked: 0, cleared: 0 };
  // Past their pay day, never paid and no Wise file made: clear them, so their invoices move on
  const stale = await prisma.paymentRun.findMany({ where: { standing: true, status: "draft", wiseAt: null }, select: { id: true, payOn: true } });
  for (const r of stale) if (londonDate(r.payOn) < today) { await prisma.paymentRun.delete({ where: { id: r.id } }); out.cleared++; }

  const accounts = (await weeklyAccounts()).filter(a => a.weekly);
  // An account no longer ticked (18 Dec 2026, "PSG Rental and Apps shouldn't have their own payment runs"): its
  // weekly runs that nobody has approved or made a Wise file for go, so their invoices are free for another run
  const gone = await prisma.paymentRun.deleteMany({ where: { standing: true, status: "draft", approvedAt: null, wiseAt: null, OR: [{ entityId: null }, { entityId: { notIn: accounts.map(a => a.id) } }] } });
  out.cleared += gone.count;
  const fridays = weeklyFridays(now, BANK_HOLIDAYS);
  for (const a of accounts) {
    for (const friday of fridays) {
      const payDay = payDayFor(friday, BANK_HOLIDAYS);
      const payOn = new Date(`${payDay}T12:00:00Z`);
      // Found by its cut-off, which never moves (Finance may change the pay day)
      let run = await prisma.paymentRun.findFirst({ where: { standing: true, entityId: a.id, cutoffAt: cutoffFor(friday) } });
      if (!run) {
        for (let tries = 0; tries < 5 && !run; tries++) {
          try {
            run = await prisma.paymentRun.create({ data: { number: await nextRunNumber(), ...(await nextRunCode(a.id)), payOn, entityId: a.id, standing: true, cutoffAt: cutoffFor(friday), note: "Weekly run" } });
            out.made++;
          } catch (e) { if (!((e as { code?: string })?.code === "P2002" || /unique constraint/i.test(String((e as Error)?.message)))) throw e; }
        }
        if (!run) continue;
      }
      if (run.status !== "draft") continue;
      // Fill it, until someone approves it (then it's settled: anything later waits for the next run)
      if (!run.approvedAt && !run.wiseAt && run.cutoffAt) {
        const onDraft = (await prisma.paymentRunItem.findMany({ where: { run: { status: "draft" } }, select: { invoiceId: true } })).map(x => x.invoiceId);
        // Taken off this run: not added back. Taken off an earlier week's run: it comes onto this one (Toby, 18 Dec
        // 2026: "when i do that it should move them to the following weeks run")
        const leftOut = leftOutOf(run.leftOut);
        const rows = await prisma.companyInvoice.findMany({
          where: { type: "purchase", kind: "invoice", status: { notIn: ["paid", "void"] }, approval: "approved", entityId: { in: a.companies.map(c => c.id) }, id: { notIn: [...onDraft, ...leftOut] } },
          select: { id: true, netAmount: true, vatAmount: true, paidAmount: true, status: true, createdAt: true, emailedInvoice: { select: { receivedAt: true } } },
          take: 500,
        });
        const add = rows.filter(i => inAt(i).getTime() <= run!.cutoffAt!.getTime() && leftOn(i) > 0).map(i => ({ runId: run!.id, invoiceId: i.id, amount: leftOn(i) }));
        if (add.length) { await prisma.paymentRunItem.createMany({ data: add }); out.added += add.length; }
      }
      // After the cut-off: ask for approval, once, if there's anything to pay
      // Wednesday 12:00 of the pay week (a week after its cut-off): ask for approval, once, if there's anything to pay
      if (!run.approvedAt && !run.askedAt && run.cutoffAt && now >= askFromCutoff(run.cutoffAt) && (await prisma.paymentRunItem.count({ where: { runId: run.id } }))) {
        await askToApproveRun(run.id);
        await prisma.paymentRun.update({ where: { id: run.id }, data: { askedAt: now } });
        out.asked++;
      }
    }
  }
  return out;
}

/** Invoices taken off a weekly run go straight onto the next week's run for the same account, if that one is
 *  still open (not approved, no Wise file). Otherwise the hourly check puts them on the next open run. */
export async function moveToNextWeek(run: { id: number; entityId: number | null; cutoffAt: Date | null }, items: { invoiceId: number; amount: number }[]) {
  if (!items.length || !run.cutoffAt) return null;
  const next = await prisma.paymentRun.findFirst({
    where: { standing: true, status: "draft", approvedAt: null, wiseAt: null, entityId: run.entityId, cutoffAt: { gt: run.cutoffAt } },
    orderBy: { cutoffAt: "asc" }, select: { id: true, code: true, leftOut: true, items: { select: { invoiceId: true } } },
  });
  if (!next) return null;
  const onDraft = new Set((await prisma.paymentRunItem.findMany({ where: { invoiceId: { in: items.map(i => i.invoiceId) }, run: { status: "draft" } }, select: { invoiceId: true } })).map(x => x.invoiceId));
  const add = items.filter(i => !onDraft.has(i.invoiceId));
  if (!add.length) return null;
  const ids = new Set(add.map(i => i.invoiceId));
  await prisma.$transaction([
    prisma.paymentRunItem.createMany({ data: add.map(i => ({ runId: next.id, invoiceId: i.invoiceId, amount: i.amount })) }),
    prisma.paymentRun.update({ where: { id: next.id }, data: { leftOut: JSON.stringify(leftOutOf(next.leftOut).filter(i => !ids.has(i))) } }),
  ]);
  return { code: next.code, count: add.length };
}

/** For a weekly run: invoices for its account that came in by the cut-off but still wait for their budget owner. */
export async function waitingForRun(run: { entityId: number | null; cutoffAt: Date | null }) {
  if (!run.entityId || !run.cutoffAt) return [];
  const group = await bankGroup(run.entityId);
  if (!group) return [];
  const rows = await prisma.companyInvoice.findMany({
    where: { type: "purchase", kind: "invoice", status: { notIn: ["paid", "void"] }, approval: { in: ["waiting", "queried"] }, entityId: { in: group.companies.map(c => c.id) } },
    select: { id: true, party: true, reference: true, netAmount: true, vatAmount: true, paidAmount: true, status: true, approval: true, createdAt: true, emailedInvoice: { select: { receivedAt: true } } },
    take: 500,
  });
  return rows.filter(i => inAt(i).getTime() <= run.cutoffAt!.getTime()).map(i => ({ id: i.id, party: i.party, reference: i.reference, amount: leftOn(i), queried: i.approval === "queried" }));
}
