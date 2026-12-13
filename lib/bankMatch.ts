// Reconciling Wise lines (13 Dec 2026): money in to sales invoices; money out to supplier invoices (paying
// them, or ticking off ones already paid through a payment run), to expenses (card spend), or coded straight
// to the books (direct debits, fees, anything with no invoice). Used by Finance's buttons and by the Hub
// itself, which matches everything it's sure of as soon as Wise is read.
import { prisma } from "@/lib/prisma";
import { bankOf } from "@/lib/cashFlow";
import { recordPayment, CHANGED } from "@/lib/invoicePayments";
import { settle } from "@/lib/salesInvoices";
import { logInvoice } from "@/lib/invoiceHistory";
import { closedUpTo } from "@/lib/financeLock";
import { bookOfEntity, checkNominal } from "@/lib/nominalCodes";
import { payeeKey, suggest, suggestOut, type OpenBill, type OpenInv, type SpentExp } from "@/lib/wiseCore";

const r2 = (n: number) => Math.round(n * 100) / 100;
type Line = NonNullable<Awaited<ReturnType<typeof prisma.bankLine.findUnique>>>;
type Who = { userId: number | null; admin: boolean; auto?: boolean };
export type Done = { ok: true; paymentId?: number } | { error: string; status: number };
export const TAX_CHOICES = ["standard", "zero", "exempt", "none"] as const;
export type TaxChoice = typeof TAX_CHOICES[number];

async function closed(date: Date, who: Who): Promise<Done | null> {
  const upTo = await closedUpTo();
  if (!upTo || date.toISOString().slice(0, 10) > upTo || who.admin) return null;
  return { error: `The books are closed up to ${upTo}, so only an admin can change this`, status: 403 };
}
// One click at a time (round 5 audit, 13 Dec 2026): a line is claimed ("busy") before anything is recorded,
// so a double click, or a click while the hourly Wise check runs, can't record the money twice. If it
// can't be done after all, the line goes back to how it was.
async function withClaim(line: Line, fn: () => Promise<Done>): Promise<Done> {
  const c = await prisma.bankLine.updateMany({ where: { id: line.id, status: line.status, doneAt: line.doneAt }, data: { status: "busy", doneAt: new Date() } });
  if (!c.count) return { error: "Someone else has just dealt with this line: refresh to see it", status: 409 };
  const back = () => prisma.bankLine.updateMany({ where: { id: line.id, status: "busy" }, data: { status: line.status, doneAt: line.doneAt } });
  try {
    const r = await fn();
    if (!("ok" in r)) await back();
    return r;
  } catch (e) { await back(); throw e; }
}
/** Lines left "busy" by a crash part-way (they were new before): back to waiting after 5 minutes. */
async function freeStuck() {
  await prisma.bankLine.updateMany({ where: { status: "busy", doneAt: { lt: new Date(Date.now() - 5 * 60_000) }, paymentId: null, expenseId: null, nominalCode: null }, data: { status: "new", doneAt: null } });
}

const note = (l: Line) => `Wise${l.counterparty ? `: ${l.counterparty}` : ""}${l.reference ? ` (${l.reference})` : ""}`.slice(0, 300);
const by = (who: Who) => ({ byId: who.userId, doneAt: new Date(), auto: !!who.auto });

export const matchIn = (line: Line, invoiceId: number, who: Who) => withClaim(line, () => matchInNow(line, invoiceId, who));
export const matchBill = (line: Line, invoiceId: number, who: Who) => withClaim(line, () => matchBillNow(line, invoiceId, who));
export const matchExpense = (line: Line, expenseId: number, who: Who) => withClaim(line, () => matchExpenseNow(line, expenseId, who));
export const codeLine = (line: Line, c: Parameters<typeof codeLineNow>[1], who: Who) => withClaim(line, () => codeLineNow(line, c, who));
export const undoLine = (line: Line, who: Who): Promise<Done> => (line.status === "new" ? Promise.resolve({ ok: true }) : withClaim(line, () => undoLineNow(line, who)));

/** Money in → a numbered sales invoice: records the payment. */
async function matchInNow(line: Line, invoiceId: number, who: Who): Promise<Done> {
  if (line.status !== "new") return { error: "It's already been dealt with", status: 409 };
  if (line.currency !== "GBP") return { error: `It's in ${line.currency}: record it on the invoice by hand, in pounds`, status: 400 };
  const inv = await prisma.companyInvoice.findUnique({ where: { id: invoiceId }, select: { id: true, type: true, kind: true, status: true, number: true, netAmount: true, vatAmount: true, paidAmount: true } });
  if (!inv || inv.type !== "sales" || inv.kind === "credit" || !inv.number) return { error: "Pick a numbered sales invoice", status: 400 };
  if (inv.status === "void") return { error: "That invoice is void", status: 409 };
  const left = r2(inv.netAmount + inv.vatAmount - inv.paidAmount);
  if (line.amount > left + 0.005) return { error: `That's £${line.amount.toFixed(2)} but only £${left.toFixed(2)} is left on ${inv.number}: record it on the invoices by hand`, status: 400 };
  const lock = await closed(line.date, who); if (lock) return lock;
  const pay = await recordPayment(inv.id, inv.paidAmount, { amount: line.amount, paidOn: line.date, method: "bank", note: note(line), byId: who.userId });
  if (!pay) return { error: CHANGED, status: 409 };
  await prisma.bankLine.update({ where: { id: line.id }, data: { status: "matched", invoiceId: inv.id, paymentId: pay.id, ...by(who) } });
  await settle(inv.id);
  await logInvoice(inv.id, "payment", who.userId, { detail: `Payment of £${line.amount.toFixed(2)} on ${line.date.toISOString().slice(0, 10)} matched from Wise${who.auto ? " automatically" : ""}${line.counterparty ? ` (${line.counterparty})` : ""}` });
  return { ok: true, paymentId: pay.id };
}

/** Money out → a supplier invoice: records the payment, or (already paid in full, say by a payment run)
 *  just ticks it off against the bank. */
async function matchBillNow(line: Line, invoiceId: number, who: Who): Promise<Done> {
  if (line.status !== "new") return { error: "It's already been dealt with", status: 409 };
  if (line.currency !== "GBP") return { error: `It's in ${line.currency}: record it on the invoice by hand, in pounds`, status: 400 };
  const inv = await prisma.companyInvoice.findUnique({ where: { id: invoiceId }, select: { id: true, type: true, kind: true, status: true, reference: true, party: true, netAmount: true, vatAmount: true, paidAmount: true } });
  if (!inv || inv.type !== "purchase" || inv.kind === "credit") return { error: "Pick a supplier invoice", status: 400 };
  if (inv.status === "void") return { error: "That invoice is void", status: 409 };
  const gross = r2(inv.netAmount + inv.vatAmount), left = r2(gross - inv.paidAmount);
  const lock = await closed(line.date, who); if (lock) return lock;
  if (left < 0.005) {
    if (Math.abs(gross - line.amount) > 0.005) return { error: `That invoice is already paid, and for £${gross.toFixed(2)}, not £${line.amount.toFixed(2)}`, status: 400 };
    await prisma.bankLine.update({ where: { id: line.id }, data: { status: "matched", invoiceId: inv.id, ...by(who) } });
    await logInvoice(inv.id, "note", who.userId, { detail: `Payment seen leaving Wise on ${line.date.toISOString().slice(0, 10)}${who.auto ? " (ticked off automatically)" : ""}` });
    return { ok: true };
  }
  // Part-paid by a payment run (round 5 audit): the run's payment of this amount that no bank line has yet
  // is this money leaving, so the line is ticked off against it rather than recording it again
  const runPays = await prisma.paymentRunItem.findMany({ where: { invoiceId: inv.id, paymentId: { not: null } }, select: { paymentId: true, amount: true } });
  const taken = new Set((await prisma.bankLine.findMany({ where: { paymentId: { in: runPays.map(r => r.paymentId!) } }, select: { paymentId: true } })).map(b => b.paymentId));
  const fromRun = runPays.find(r => !taken.has(r.paymentId) && Math.abs(r.amount - line.amount) < 0.005);
  if (fromRun) {
    await prisma.bankLine.update({ where: { id: line.id }, data: { status: "matched", invoiceId: inv.id, paymentId: fromRun.paymentId, ...by(who) } });
    await logInvoice(inv.id, "note", who.userId, { detail: `Payment-run payment of £${line.amount.toFixed(2)} seen leaving Wise on ${line.date.toISOString().slice(0, 10)}${who.auto ? " (ticked off automatically)" : ""}` });
    return { ok: true, paymentId: fromRun.paymentId! };
  }
  if (line.amount > left + 0.005) return { error: `That's £${line.amount.toFixed(2)} but only £${left.toFixed(2)} is left to pay on it: record it on the invoices by hand`, status: 400 };
  const pay = await recordPayment(inv.id, inv.paidAmount, { amount: line.amount, paidOn: line.date, method: "bank", note: note(line), byId: who.userId });
  if (!pay) return { error: CHANGED, status: 409 };
  await prisma.bankLine.update({ where: { id: line.id }, data: { status: "matched", invoiceId: inv.id, paymentId: pay.id, ...by(who) } });
  await settle(inv.id);
  await logInvoice(inv.id, "payment", who.userId, { detail: `Payment of £${line.amount.toFixed(2)} on ${line.date.toISOString().slice(0, 10)} matched from Wise${who.auto ? " automatically" : ""}` });
  return { ok: true, paymentId: pay.id };
}

/** Money out → an expense (card spend, or paying back a claim): marks it paid if it isn't. */
async function matchExpenseNow(line: Line, expenseId: number, who: Who): Promise<Done> {
  if (line.status !== "new") return { error: "It's already been dealt with", status: 409 };
  const e = await prisma.productionExpense.findUnique({ where: { id: expenseId }, select: { id: true, status: true, netAmount: true, vatAmount: true } });
  if (!e || e.status === "rejected") return { error: "Pick an expense", status: 400 };
  const lock = await closed(line.date, who); if (lock) return lock;
  const wasPaid = e.status === "paid";
  if (!wasPaid) await prisma.productionExpense.update({ where: { id: e.id }, data: { status: "paid", paidAt: line.date, paymentMethod: line.kind === "card" ? "card" : "transfer" } });
  await prisma.bankLine.update({ where: { id: line.id }, data: { status: "matched", expenseId: e.id, expensePrev: wasPaid ? null : e.status, ...by(who) } });
  return { ok: true };
}

/** Money out (or in) with no invoice → coded to a nominal code: goes to Sage as a bank payment (or receipt). */
async function codeLineNow(line: Line, c: { nominalCode: unknown; tax: unknown; vat?: unknown; details?: unknown; remember?: boolean }, who: Who): Promise<Done> {
  if (line.status !== "new") return { error: "It's already been dealt with", status: 409 };
  if (line.currency !== "GBP") return { error: `It's in ${line.currency}: put it in Sage by hand, in pounds`, status: 400 };
  // TWS is its own Sage company (13 Dec 2026): a TWS Wise line is coded from TWS's list
  const n = await checkNominal(c.nominalCode, undefined, await bookOfEntity(line.entityId));
  if ("error" in n) return { error: n.error, status: 400 };
  if (!n.code) return { error: "Pick a nominal code", status: 400 };
  const tax = TAX_CHOICES.includes(c.tax as TaxChoice) ? c.tax as TaxChoice : null;
  if (!tax) return { error: "Pick the VAT", status: 400 };
  const vat = tax === "standard" ? (c.vat === undefined || c.vat === "" || c.vat === null ? r2(line.amount / 6) : r2(Number(c.vat))) : 0;
  if (!(vat >= 0) || vat >= line.amount) return { error: "The VAT must be less than the amount", status: 400 };
  const details = (typeof c.details === "string" && c.details.trim() ? c.details.trim() : line.counterparty || line.description || "Wise").slice(0, 200);
  const lock = await closed(line.date, who); if (lock) return lock;
  await prisma.bankLine.update({ where: { id: line.id }, data: { status: "coded", nominalCode: n.code, taxCode: tax, vat, details, ...by(who) } });
  const key = payeeKey(line.counterparty);
  if (c.remember && key) await prisma.bankPayeeRule.upsert({ where: { payee: key }, create: { payee: key, nominalCode: n.code, taxCode: tax, details }, update: { nominalCode: n.code, taxCode: tax, details } });
  return { ok: true };
}

/** Puts a line back to be dealt with again, undoing what matching or coding did (unless it's gone to Sage). */
async function undoLineNow(line: Line, who: Who): Promise<Done> {
  if (line.status === "new") return { ok: true };
  if (line.sageExportId) return { error: "That's gone to Sage: put it right in Sage by hand", status: 409 };
  // A payment run's own payment, only ticked off against this line: it stays; the line just lets go of it
  const runPay = line.paymentId ? await prisma.paymentRunItem.findFirst({ where: { paymentId: line.paymentId }, select: { id: true } }) : null;
  if (line.paymentId && !runPay) {
    const p = await prisma.invoicePayment.findUnique({ where: { id: line.paymentId }, select: { id: true, invoiceId: true, amount: true, sageExportId: true } });
    if (p?.sageExportId) return { error: "That payment has gone to Sage: take it off on the invoice instead (it asks why)", status: 409 };
    if (p) {
      await prisma.invoicePayment.delete({ where: { id: p.id } });
      await settle(p.invoiceId);
      await logInvoice(p.invoiceId, "payment_removed", who.userId, { detail: `Took off the payment of £${p.amount.toFixed(2)} from Wise (matched by mistake)` });
    }
  }
  if (line.expenseId && line.expensePrev) {
    const e = await prisma.productionExpense.findUnique({ where: { id: line.expenseId }, select: { sageExportId: true } });
    if (e?.sageExportId) return { error: "That expense has gone to Sage as paid: put it right in Sage by hand", status: 409 };
    if (e) await prisma.productionExpense.update({ where: { id: line.expenseId }, data: { status: line.expensePrev, paidAt: null } });
  }
  await prisma.bankLine.update({ where: { id: line.id }, data: { status: "new", invoiceId: null, paymentId: null, expenseId: null, expensePrev: null, nominalCode: null, taxCode: null, vat: null, details: null, byId: null, doneAt: null, auto: false } });
  return { ok: true };
}

// ── Matching by itself ────────────────────────────────────────────────────────────────────────────────
// Only when one match is clearly right: a strong score, and nothing else close. Everything else waits for
// Finance. Money in: the invoice number in the reference and the right amount, or the right amount and the
// payer's name. Money out: the same for supplier invoices; for card spend, the same amount within 3 days;
// and payees Finance have told it how to code.
const AUTO_IN = 50, AUTO_OUT = 70, GAP = 25;
export const sureOf = <T extends { score: number }>(list: T[], min: number) => list.length && list[0].score >= min && (list.length === 1 || list[0].score - list[1].score >= GAP) ? list[0] : null;

// Only one automatic run at a time (the hourly feed and an upload could start together)
let running: Promise<{ matched: number; coded: number }> | null = null;
export function autoReconcile(): Promise<{ matched: number; coded: number }> {
  if (running) return running.then(() => autoReconcile()); // lines added meanwhile get their turn after
  running = autoReconcileNow().finally(() => { running = null; });
  return running;
}

async function autoReconcileNow(): Promise<{ matched: number; coded: number }> {
  await freeStuck();
  const fresh = await prisma.bankLine.findMany({ where: { status: "new", currency: "GBP" }, orderBy: { date: "asc" }, take: 500 });
  if (!fresh.length) return { matched: 0, coded: 0 };
  const who: Who = { userId: null, admin: false, auto: true };
  let matched = 0, coded = 0;
  // Each company's Wise lines only to its own invoices (13 Dec 2026: PSG and TWS have separate Wise accounts);
  // companies that share a bank account count as one, and a line or invoice with no company can go either way
  const ents = await prisma.entity.findMany({ select: { id: true, name: true, shortName: true, bankWithId: true } });
  const same = (a: number | null, b: number | null) => a == null || b == null || bankOf(ents, a) === bankOf(ents, b);
  const ins = fresh.filter(l => l.direction !== "out"), outs = fresh.filter(l => l.direction === "out");
  if (ins.length) {
    const open: OpenInv[] = (await prisma.companyInvoice.findMany({
      where: { type: "sales", kind: "invoice", number: { not: null }, status: { notIn: ["void", "paid", "draft"] } },
      select: { id: true, number: true, party: true, netAmount: true, vatAmount: true, paidAmount: true, entityId: true, client: { select: { name: true, accountRef: true } } }, take: 3000,
    })).map(i => ({ id: i.id, number: i.number!, party: i.party, left: r2(i.netAmount + i.vatAmount - i.paidAmount), clientName: i.client?.name ?? null, accountRef: i.client?.accountRef ?? null, entityId: i.entityId })).filter(i => i.left > 0);
    for (const l of ins) {
      const best = sureOf(suggest(l, open.filter(i => same(l.entityId, i.entityId ?? null)), 5), AUTO_IN);
      // From an uploaded CSV (round 5 audit): only on the invoice number in the reference, as a CSV can be edited
      if (l.source === "csv" && best && !best.why.some(w => w.endsWith(" in the reference") && w.startsWith(best.number))) continue;
      // The amount must be right too, so a part payment never closes an invoice by itself
      if (!best || Math.abs(best.left - l.amount) > 0.005) continue;
      const r = await matchIn(l, best.invoiceId, who);
      if ("ok" in r) { matched++; const i = open.find(x => x.id === best.invoiceId); if (i) i.left = 0; }
    }
  }
  if (outs.length) {
    const linked = await prisma.bankLine.findMany({ where: { direction: "out", status: "matched" }, select: { invoiceId: true, expenseId: true } });
    const usedInv = new Set(linked.map(l => l.invoiceId).filter(Boolean)), usedExp = new Set(linked.map(l => l.expenseId).filter(Boolean));
    const since = new Date(Date.now() - 90 * 86400000);
    const dates = outs.map(l => l.date.getTime());
    const lo = new Date(Math.min(...dates) - 14 * 86400000), hi = new Date(Math.max(...dates) + 14 * 86400000);
    const [inv, ex, rules] = await Promise.all([
      prisma.companyInvoice.findMany({ where: { type: "purchase", kind: "invoice", status: { not: "void" }, OR: [{ status: { not: "paid" } }, { updatedAt: { gte: since } }] }, select: { id: true, reference: true, party: true, netAmount: true, vatAmount: true, paidAmount: true, entityId: true, supplier: { select: { name: true } } }, take: 3000 }),
      prisma.productionExpense.findMany({ where: { status: { not: "rejected" }, OR: [{ date: { gte: lo, lte: hi } }, { date: null, createdAt: { gte: lo, lte: hi } }] }, select: { id: true, description: true, supplier: true, netAmount: true, vatAmount: true, date: true, createdAt: true, status: true }, take: 2000 }),
      prisma.bankPayeeRule.findMany(),
    ]);
    const bills: OpenBill[] = inv.filter(i => !usedInv.has(i.id)).map(i => { const gross = r2(i.netAmount + i.vatAmount); return { id: i.id, ref: i.reference || `#${i.id}`, party: i.supplier?.name || i.party, left: r2(gross - i.paidAmount), gross, paid: gross - i.paidAmount < 0.005, entityId: i.entityId }; });
    const exps: SpentExp[] = ex.filter(e => !usedExp.has(e.id)).map(e => ({ id: e.id, label: e.description, gross: r2(e.netAmount + e.vatAmount), date: e.date ?? e.createdAt, supplier: e.supplier, paid: e.status === "paid" }));
    const rule = new Map(rules.map(r => [r.payee, r]));
    for (const l of outs) {
      const mine = bills.filter(b => same(l.entityId, b.entityId ?? null));
      const best = sureOf(suggestOut(l, mine, exps, 5), AUTO_OUT);
      // From an uploaded CSV (round 5 audit, 13 Dec 2026): only a supplier invoice whose number is in the
      // reference; card spend, ticking off and remembered payees wait for Finance, as a CSV can be edited
      if (l.source === "csv") {
        const ref = `${l.reference ?? ""}`.toLowerCase();
        const bill = best?.kind === "invoice" ? mine.find(b => b.id === best.id) : null;
        if (!bill || bill.paid || !bill.ref || bill.ref.length < 3 || !ref.includes(bill.ref.toLowerCase())) continue;
      }
      if (best && Math.abs(best.amount - l.amount) < 0.005) {
        const r = best.kind === "invoice" ? await matchBill(l, best.id, who) : await matchExpense(l, best.id, who);
        if ("ok" in r) {
          matched++;
          if (best.kind === "invoice") { const i = bills.findIndex(b => b.id === best.id); if (i >= 0) bills.splice(i, 1); }
          else { const i = exps.findIndex(e => e.id === best.id); if (i >= 0) exps.splice(i, 1); }
          continue;
        }
      }
      const r = rule.get(payeeKey(l.counterparty));
      if (r) {
        const done = await codeLine(l, { nominalCode: r.nominalCode, tax: r.taxCode, details: r.details }, who);
        if ("ok" in done) coded++;
      }
    }
  }
  return { matched, coded };
}
