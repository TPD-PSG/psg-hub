// Invoicing a TWS build's client through Finance (12 Dec 2026, Toby). Each build is billed one of three
// ways: staged payments (the usual), fully upfront, or after. Its invoices are set as payments, each
// with an amount and a due date. Once the build is confirmed, a workshop manager presses Flag to invoice
// and all its payments go to Finance together (one FinanceFlag each, kind "tws_invoice"); Finance make
// the drafts on Finance › Invoices › TWS and send them all at the same time, each due on its own date.
// A build billed after is prompted once Delivery is done.
import { prisma } from "@/lib/prisma";
import { jobFigures } from "@/lib/jobCosting";
import { isWorkshopManager, workshopManagers } from "@/lib/workshopCalendar";
import { canAccess, parsePerms } from "@/lib/permissions";
import { notify } from "@/lib/clientPortal";
import { dropFlagDraft, draftInvoiceForFlag } from "@/lib/flagInvoices";

export const BILLING = { staged: "Staged payments", upfront: "Fully upfront", after: "Billed after" } as const;
export type Billing = keyof typeof BILLING;
export const billingOf = (b: string | null | undefined): Billing => (b === "upfront" || b === "after" ? b : "staged");

const r2 = (n: number) => Math.round(n * 100) / 100;
const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

/** The build's price ex VAT (accepted quote plus approved variations, else the agreed price), its VAT
 *  rate, and the quote's payment terms and PO. */
async function priceOf(jobId: number) {
  const j = await prisma.job.findUnique({
    where: { id: jobId },
    select: {
      price: true,
      quotes: { orderBy: { decidedAt: "desc" }, select: { status: true, vatRate: true, paymentTerms: true, customerPo: true, lines: { select: { quantity: true, unitCost: true, unitPrice: true, leaveOut: true } } } },
      variations: { where: { status: "approved" }, select: { status: true, lines: { select: { quantity: true, unitCost: true, unitPrice: true } } } },
    },
  });
  if (!j) return null;
  const f = jobFigures({ price: j.price, quotes: j.quotes, time: [], costs: [], psgExpenses: [], variations: j.variations });
  const accepted = j.quotes.find(q => q.status === "accepted");
  return { price: f.price == null ? null : r2(f.price), vatRate: accepted?.vatRate ?? 20, terms: accepted?.paymentTerms ?? null, po: accepted?.customerPo ?? null };
}

/** Payments suggested for a build: the quote's terms ("50 / 30 / 20") for staged, else one payment. */
export function suggestPayments(billing: Billing, price: number, terms: string | null) {
  if (billing === "upfront") return [{ label: "Full payment, in advance", amount: price, dueDate: null as string | null }];
  if (billing === "after") return [{ label: "Full payment, after delivery", amount: price, dueDate: null as string | null }];
  const pcts = (terms ?? "").match(/\d+(\.\d+)?/g)?.map(Number).filter(n => n > 0) ?? [];
  const parts = pcts.length > 1 && Math.abs(pcts.reduce((s, n) => s + n, 0) - 100) < 0.01 ? pcts : [50, 50];
  let left = price;
  return parts.map((p, i) => {
    const amount = i === parts.length - 1 ? r2(left) : r2((price * p) / 100);
    left = r2(left - amount);
    return { label: `Stage payment ${i + 1} of ${parts.length} (${p}%)`, amount, dueDate: null as string | null };
  });
}

/** Who may see a build's invoicing (money) and who may change and flag it (workshop managers). */
export async function billingAccess(userId: number, role: string, permissions: string | null | undefined, entityId: number | null) {
  const perms = parsePerms(permissions ?? null);
  const seeMoney = role === "admin" || canAccess(perms, "bd", role) || canAccess(perms, "finance", role);
  const manager = entityId != null && (await isWorkshopManager(userId, role, entityId));
  return { see: seeMoney || manager, manage: manager };
}

const FLAG_VIEW = { select: { id: true, status: true, paidAt: true, reference: true, netAmount: true, salesInvoice: { select: { id: true, number: true, status: true } } } } as const;

/** Everything the build's Invoicing panel shows. */
export async function billingView(jobId: number) {
  const [j, p] = await Promise.all([
    prisma.job.findUnique({
      where: { id: jobId },
      select: {
        id: true, number: true, title: true, billing: true, entityId: true, client: { select: { name: true } },
        stageRows: { where: { stage: { in: ["confirmation", "delivery"] } }, select: { stage: true, status: true, completedAt: true } },
        payments: { orderBy: { sortOrder: "asc" }, select: { id: true, label: true, amount: true, dueDate: true, financeFlag: FLAG_VIEW } },
      },
    }),
    priceOf(jobId),
  ]);
  if (!j || !p) return null;
  const billing = billingOf(j.billing);
  const confirmed = j.stageRows.some(s => s.stage === "confirmation" && s.status === "done");
  const delivered = j.stageRows.some(s => s.stage === "delivery" && s.status === "done");
  const total = r2(j.payments.reduce((s, x) => s + x.amount, 0));
  const flagged = j.payments.some(x => x.financeFlag);
  return {
    billing, price: p.price, vatRate: p.vatRate, terms: p.terms, client: j.client?.name ?? null, confirmed, delivered,
    payments: j.payments.map(x => ({ id: x.id, label: x.label, amount: x.amount, dueDate: day(x.dueDate), flag: x.financeFlag })),
    total, flagged,
    suggested: p.price != null ? suggestPayments(billing, p.price, p.terms) : [],
  };
}

type PaymentIn = { id?: number; label: string; amount: number; dueDate: Date | null };

/** Parse the payments sent from the panel. */
export function paymentsFrom(raw: unknown): PaymentIn[] | { error: string } {
  if (!Array.isArray(raw) || raw.length > 24) return { error: "Send up to 24 payments" };
  const out: PaymentIn[] = [];
  for (const x of raw as Record<string, unknown>[]) {
    const label = typeof x?.label === "string" ? x.label.trim().slice(0, 120) : "";
    const amount = Math.round(Number(x?.amount) * 100) / 100;
    if (!label) return { error: "Give each payment a name" };
    if (!Number.isFinite(amount) || amount <= 0) return { error: `Put in how much "${label}" is` };
    const d = typeof x?.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x.dueDate) ? new Date(`${x.dueDate}T00:00:00Z`) : null;
    const id = Number(x?.id);
    out.push({ id: Number.isInteger(id) && id > 0 ? id : undefined, label, amount, dueDate: d });
  }
  return out;
}

/** Save how the build is billed and its payments. Payments Finance have already invoiced can't change. */
export async function savePayments(jobId: number, billingRaw: unknown, list: PaymentIn[]): Promise<{ ok: true } | { error: string; status?: number }> {
  const billing = billingOf(typeof billingRaw === "string" ? billingRaw : null);
  const had = await prisma.jobPayment.findMany({ where: { jobId }, select: { id: true, label: true, amount: true, dueDate: true, financeFlag: { select: { status: true } } } });
  const done = had.filter(h => h.financeFlag?.status === "done");
  for (const d of done) {
    const now = list.find(x => x.id === d.id);
    if (!now || now.amount !== d.amount || now.label !== d.label || day(now.dueDate) !== day(d.dueDate)) return { error: `Finance have already invoiced "${d.label}", so it can't change. Ask Finance to open it again first.`, status: 409 };
  }
  const keep = new Set(list.map(x => x.id).filter((x): x is number => !!x && had.some(h => h.id === x)));
  await prisma.$transaction(async tx => {
    await tx.job.update({ where: { id: jobId }, data: { billing } });
    for (const h of had) if (!keep.has(h.id)) await tx.jobPayment.delete({ where: { id: h.id } });
    for (const [i, x] of list.entries()) {
      const data = { label: x.label, amount: x.amount, dueDate: x.dueDate, sortOrder: i };
      if (x.id && keep.has(x.id)) await tx.jobPayment.update({ where: { id: x.id }, data });
      else await tx.jobPayment.create({ data: { ...data, jobId } });
    }
  });
  // Flags still open for removed payments went with them (set null): withdraw those, and bring the rest up to date
  await prisma.financeFlag.deleteMany({ where: { jobId, kind: "tws_invoice", jobPaymentId: null, status: "open" } });
  if (had.some(h => h.financeFlag)) await refreshFlags(jobId, null);
  return { ok: true };
}

/** Flag all the build's payments to Finance at once (or bring open flags up to date). */
export async function flagAll(jobId: number, userId: number): Promise<{ flagged: number } | { error: string; status?: number }> {
  const v = await billingView(jobId);
  if (!v) return { error: "Not found", status: 404 };
  if (!v.confirmed) return { error: "Mark Confirmation done before flagging the build to invoice" };
  if (!v.client) return { error: "Add the client to the build first" };
  if (v.price == null || v.price <= 0) return { error: "The build has no price yet: accept its quote or give it an agreed price" };
  if (!v.payments.length) return { error: "Set the payments first" };
  if (Math.abs(v.total - v.price) > 0.01) return { error: `The payments come to £${v.total.toFixed(2)}, but the build is £${v.price.toFixed(2)}. Make them add up first.` };
  if (v.billing === "staged" && v.payments.some(p => !p.dueDate)) return { error: "Give each stage payment its due date" };
  const n = await refreshFlags(jobId, userId);
  await tellFinanceAboutBuild(jobId, n.created);
  return { flagged: v.payments.length };
}

/** Make or update each payment's flag (one each, key tws:<paymentId>). Done ones are left alone. */
async function refreshFlags(jobId: number, userId: number | null) {
  const j = await prisma.job.findUnique({ where: { id: jobId }, select: { number: true, title: true, entityId: true, client: { select: { name: true, billingName: true } }, payments: { orderBy: { sortOrder: "asc" }, select: { id: true, label: true, amount: true, dueDate: true, financeFlag: { select: { id: true, status: true } } } } } });
  const p = await priceOf(jobId);
  if (!j || !p || !j.entityId) return { created: 0 };
  const party = j.client?.billingName || j.client?.name || "Client";
  let created = 0;
  for (const [i, x] of j.payments.entries()) {
    if (x.financeFlag?.status === "done") continue;
    const data = {
      party, description: `TWS build ${j.number}: ${j.title} · ${x.label}`, netAmount: x.amount, vatAmount: r2((x.amount * p.vatRate) / 100), dueDate: x.dueDate,
      details: [`Invoice ${i + 1} of ${j.payments.length} for this build, made and sent together with the others`, p.terms ? `Quote payment terms: ${p.terms}` : null, p.po ? `Customer PO ${p.po}` : null].filter(Boolean).join("\n"),
    };
    if (x.financeFlag) {
      await prisma.financeFlag.update({ where: { id: x.financeFlag.id }, data });
      await draftInvoiceForFlag(x.financeFlag.id, userId, false).catch(() => null); // a draft Finance made follows
    } else {
      await prisma.financeFlag.create({ data: { ...data, key: `tws:${x.id}`, entityId: j.entityId, kind: "tws_invoice", jobId, jobPaymentId: x.id, flaggedById: userId } });
      created++;
    }
  }
  return { created };
}

/** One notification to Finance for the build, however many invoices. */
async function tellFinanceAboutBuild(jobId: number, created: number) {
  if (!created) return;
  const j = await prisma.job.findUnique({ where: { id: jobId }, select: { number: true, title: true, entityId: true, client: { select: { name: true } }, payments: { select: { amount: true } } } });
  if (!j?.entityId) return;
  const users = await prisma.user.findMany({ where: { deactivatedAt: null, role: { in: ["admin", "member"] } }, select: { id: true, role: true, permissions: true } });
  const ids = users.filter(u => {
    if (u.role === "admin") return true;
    const perms = parsePerms(u.permissions);
    if (!canAccess(perms, "finance", u.role)) return false;
    const limit = perms.entityIds ?? perms.spaceEntityIds;
    return !Array.isArray(limit) || limit.map(Number).includes(j.entityId!);
  }).map(u => u.id);
  const n = j.payments.length, net = r2(j.payments.reduce((s, x) => s + x.amount, 0));
  await notify(ids, { title: `TWS build to invoice: ${j.client?.name ?? "client"} · ${n} invoice${n === 1 ? "" : "s"}`, body: `${j.number}: ${j.title} · £${net.toFixed(2)} + VAT. Make and send ${n === 1 ? "it" : "them together"}.`, link: "/finance?tab=tws", kind: "finance_flag" });
}

/** Take back the build's open flags (and any unused drafts). */
export async function withdrawAll(jobId: number) {
  const open = await prisma.financeFlag.findMany({ where: { jobId, kind: "tws_invoice", status: "open" }, select: { id: true, salesInvoiceId: true } });
  for (const f of open) { await prisma.financeFlag.delete({ where: { id: f.id } }); await dropFlagDraft(f.salesInvoiceId); }
  return open.length;
}

/** Delivery done on a build billed after: tell its managers once to flag it to invoice. */
export async function promptBillAfter(jobId: number) {
  const j = await prisma.job.findUnique({ where: { id: jobId }, select: { number: true, title: true, billing: true, entityId: true, afterBillPrompted: true, jobType: true, entity: { select: { slug: true } },
    stageRows: { where: { stage: "delivery", status: "done" }, select: { id: true } }, financeFlags: { select: { id: true } } } });
  if (!j || j.jobType !== "workshop" || billingOf(j.billing) !== "after" || j.afterBillPrompted || !j.stageRows.length || j.financeFlags.length || !j.entityId) return;
  const claimed = await prisma.job.updateMany({ where: { id: jobId, afterBillPrompted: false }, data: { afterBillPrompted: true } });
  if (!claimed.count) return;
  await notify(await workshopManagers(j.entityId), { title: `${j.number} is delivered: flag it to invoice`, body: `${j.title} is billed after. Check its payment and press Flag to invoice.`, link: j.entity?.slug ? `/spaces/${j.entity.slug}/jobs/${jobId}` : null, kind: "tws_bill_after" });
}
