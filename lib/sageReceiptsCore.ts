// Payments from a Sage 50 report (13 Dec 2026, Toby: upload a Sage report). Finance export a list of
// customer receipts from Sage as CSV; the Hub reads it, works out which columns hold the invoice number,
// amount and date (Finance can change them), and matches each receipt to a numbered sales invoice.
// Free of the database so the tests can check it.
import { parseCsv } from "./teamtrackImportCore.ts";

export { parseCsv };
export type Cols = { ref: number; amount: number; date: number; type: number | null };
export type Receipt = { line: number; ref: string; amount: number; date: string; type: string };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

/** A guess at the columns from Sage's usual headings (Inv Ref / Reference, Amount / Gross, Date, Type). */
export function guessCols(header: string[]): Cols {
  const h = header.map(norm);
  const find = (...names: string[]) => { for (const n of names) { const i = h.indexOf(n); if (i >= 0) return i; } for (const n of names) { const i = h.findIndex(x => x.includes(n)); if (i >= 0) return i; } return -1; };
  return {
    ref: find("invref", "invoiceref", "invoiceno", "invoicenumber", "reference", "ref"),
    amount: find("amount", "gross", "paid", "receipt", "value", "net"),
    date: find("date", "paidon", "transactiondate"),
    type: (() => { const i = find("type", "tp"); return i >= 0 ? i : null; })(),
  };
}

/** "£1,200.50", "1200.5", "(100.00)" → number; blank or junk → null. */
export function moneyOf(s: string): number | null {
  const t = (s ?? "").trim().replace(/[£,\s]/g, "");
  if (!t) return null;
  const neg = /^\(.*\)$/.test(t) || t.startsWith("-");
  const n = Number(t.replace(/[()-]/g, ""));
  return Number.isFinite(n) ? Math.round((neg ? -n : n) * 100) / 100 : null;
}

/** Sage's UK dates (31/12/2026 or 31/12/26) and ISO dates → YYYY-MM-DD. */
export function dateOf(s: string): string | null {
  const t = (s ?? "").trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (!m) return null;
  const y = m[3].length === 2 ? `20${m[3]}` : m[3];
  const d = Number(m[1]), mo = Number(m[2]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Receipts only: Sage types SR (receipt) and SA (payment on account); with no type column, every row. */
export function receiptsFrom(rows: string[][], c: Cols): Receipt[] {
  const out: Receipt[] = [];
  rows.forEach((r, i) => {
    const type = c.type != null ? (r[c.type] ?? "").trim().toUpperCase() : "";
    if (c.type != null && type && !["SR", "SA", "RECEIPT", "SALES RECEIPT"].includes(type)) return;
    const amount = moneyOf(r[c.amount] ?? ""), date = dateOf(r[c.date] ?? "");
    const ref = (r[c.ref] ?? "").trim();
    if (amount == null || amount <= 0 || !date || !ref) return;
    out.push({ line: i + 2, ref, amount: Math.abs(amount), date, type });
  });
  return out;
}

export type Inv = { id: number; number: string; party: string; gross: number; paid: number; status: string; payments: { amount: number; paidOn: string }[] };
export type Verdict = { line: number; ref: string; amount: number; date: string; invoiceId: number | null; number: string | null; party: string | null;
  status: "record" | "already" | "no_invoice" | "void" | "paid" | "over"; note: string };

/** What happens to each receipt: recorded, or why not. A receipt matching a payment the Hub already
 *  has (same invoice, amount and day) is skipped, so the same report can be uploaded twice. */
export function verdicts(receipts: Receipt[], invoices: Inv[]): Verdict[] {
  const byNumber = new Map(invoices.map(i => [i.number.toLowerCase(), i]));
  const leftNow = new Map(invoices.map(i => [i.id, Math.round((i.gross - i.paid) * 100) / 100]));
  return receipts.map(r => {
    // Sage references are sometimes "INV 3140" or "3140 W/O": the first run of digits/letters that matches
    const keys = [r.ref, ...r.ref.split(/[\s,;/]+/)].map(s => s.toLowerCase()).filter(Boolean);
    const inv = keys.map(k => byNumber.get(k)).find(Boolean) ?? null;
    const base = { line: r.line, ref: r.ref, amount: r.amount, date: r.date, invoiceId: inv?.id ?? null, number: inv?.number ?? null, party: inv?.party ?? null };
    if (!inv) return { ...base, status: "no_invoice" as const, note: "No numbered sales invoice with that number" };
    if (inv.status === "void") return { ...base, status: "void" as const, note: "That invoice is void" };
    if (inv.payments.some(p => Math.abs(p.amount - r.amount) < 0.005 && p.paidOn.slice(0, 10) === r.date)) return { ...base, status: "already" as const, note: "Already recorded" };
    const left = leftNow.get(inv.id) ?? 0;
    if (left <= 0.004) return { ...base, status: "paid" as const, note: "Already paid in full in the Hub" };
    if (r.amount > left + 0.005) return { ...base, status: "over" as const, note: `More than the £${left.toFixed(2)} left: check it in Sage` };
    leftNow.set(inv.id, Math.round((left - r.amount) * 100) / 100);
    return { ...base, status: "record" as const, note: r.amount < left - 0.005 ? `Part payment (£${(left - r.amount).toFixed(2)} still to pay)` : "Pays it in full" };
  });
}
