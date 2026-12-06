// Payment runs (6 Dec 2026): Finance picks approved supplier invoices to pay together, marks them all
// paid in one go (a bank payment on each), then checks and sends a remittance email to each supplier.
import { logInvoice } from "@/lib/invoiceHistory";
import { prisma } from "@/lib/prisma";
import { settle, invoiceSettings } from "@/lib/salesInvoices";
import { banksFor } from "@/lib/supplierBank";
import { amountFor, bySupplier, dueBy, groupKey, r2, remittanceEmail, type RunLine } from "@/lib/paymentRunCore";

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
  const clash = await prisma.paymentRunItem.findFirst({ where: { invoiceId: { in: ids }, run: { status: "draft", ...(runId ? { id: { not: runId } } : {}) } }, select: { run: { select: { number: true } }, invoice: { select: { party: true, reference: true } } } });
  if (clash) return { error: `${clash.invoice.party}'s ${clash.invoice.reference ?? "invoice"} is already on payment run ${clash.run.number}` };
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
      remittance: { ...remittanceEmail(g, run.payOn, company), sentAt: sent?.remittanceSentAt ?? null, sentTo: sent?.remittanceTo ?? null },
      bank: g.supplierId ? banks.get(g.supplierId) ?? null : null, // account number masked
    };
  });
  const total = r2(run.items.reduce((s, it) => s + it.amount, 0));
  return {
    id: run.id, number: run.number, status: run.status, payOn: run.payOn, note: run.note, entity: run.entity, company,
    createdBy: run.createdBy?.name ?? null, createdAt: run.createdAt, paidAt: run.paidAt, paidBy: run.paidBy?.name ?? null,
    count: run.items.length, total, groups,
  };
}

/** Pays everything on a draft run: a bank payment on each invoice (never more than is left). */
export async function markPaid(runId: number, userId: number) {
  const run = await prisma.paymentRun.findUnique({ where: { id: runId }, include: { items: { include: { invoice: { select: INV_SELECT } } } } });
  if (!run) return { error: "Not found", status: 404 };
  if (run.status !== "draft") return { error: "This run has already been paid", status: 409 };
  // One bank account per run: a run that mixes them (or says none) can't be paid as it stands
  const group = run.entityId ? await bankGroup(run.entityId) : null;
  if (!group) return { error: "This run doesn't say which bank account pays it: delete it and make it again", status: 409 };
  const bad = run.items.find(it => !it.invoice.entityId || !group.companies.some(c => c.id === it.invoice.entityId));
  if (bad) return { error: `${bad.invoice.party}'s ${bad.invoice.reference ?? "invoice"} is paid from a different bank account: take it off this run`, status: 409 };
  // Claim the run first, so two clicks can't pay it twice
  const claimed = await prisma.paymentRun.updateMany({ where: { id: runId, status: "draft" }, data: { status: "paid", paidAt: new Date(), paidById: userId } });
  if (!claimed.count) return { error: "This run has already been paid", status: 409 };
  const skipped: string[] = [];
  for (const it of run.items) {
    const amount = amountFor(it.amount, leftOn(it.invoice));
    if (amount <= 0) { skipped.push(`${it.invoice.party} ${it.invoice.reference ?? ""}`.trim()); continue; }
    const p = await prisma.invoicePayment.create({ data: { invoiceId: it.invoiceId, amount, paidOn: run.payOn, method: "bank", note: `Payment run ${run.number}`, byId: userId } });
    await prisma.paymentRunItem.update({ where: { id: it.id }, data: { paymentId: p.id, amount } });
    await settle(it.invoiceId);
    await logInvoice(it.invoiceId, "run", userId, { detail: `Paid £${amount.toFixed(2)} on payment run ${run.number}` });
  }
  return { skipped };
}

export async function nextRunNumber() {
  const last = await prisma.paymentRun.findFirst({ orderBy: { number: "desc" }, select: { number: true } });
  return (last?.number ?? 0) + 1;
}
