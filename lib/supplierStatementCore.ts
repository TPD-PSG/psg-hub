// Checking a supplier's statement (13 Dec 2026): the statement's lines against the Hub's purchase
// invoices from that supplier, by their invoice number. Free of the database so the tests can check it.
import { parseCsv } from "./teamtrackImportCore.ts";
import { dateOf, moneyOf } from "./sageReceiptsCore.ts";

export { parseCsv };
export type StLine = { date: string | null; ref: string; kind: "invoice" | "credit" | "payment"; amount: number };
export type StCols = { ref: number; date: number; amount: number; debit: number; credit: number; type: number };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
/** A guess at the columns: one Amount column, or separate Debit / Credit columns. */
export function guessStatementCols(header: string[]): StCols {
  const h = header.map(norm);
  const find = (...names: string[]) => { for (const n of names) { const i = h.indexOf(n); if (i >= 0) return i; } for (const n of names) { const i = h.findIndex(x => x.includes(n)); if (i >= 0) return i; } return -1; };
  const debit = find("debit", "charges", "invoiced");
  const credit = find("credit", "payments", "paid");
  return { ref: find("invoiceno", "invoicenumber", "ref", "reference", "document", "number", "no"), date: find("date"), amount: debit >= 0 && credit >= 0 ? -1 : find("amount", "value", "total", "gross", "balance"), debit, credit, type: find("type", "transaction") };
}

/** Statement lines from the CSV rows. Debits (or positive amounts) are invoices; credits are credit
 *  notes or payments (a type or reference saying payment/receipt/BACS means a payment). */
export function statementLines(rows: string[][], c: StCols): StLine[] {
  const out: StLine[] = [];
  for (const r of rows) {
    const ref = (r[c.ref] ?? "").trim();
    const type = c.type >= 0 ? (r[c.type] ?? "").toLowerCase() : "";
    let amt: number | null;
    if (c.amount >= 0) amt = moneyOf(r[c.amount] ?? "");
    else { const d = moneyOf(r[c.debit] ?? "") ?? 0, cr = moneyOf(r[c.credit] ?? "") ?? 0; amt = d || cr ? Math.round((d - cr) * 100) / 100 : null; }
    if (amt == null || amt === 0 || (!ref && !type)) continue;
    if (/balance|brought forward|b\/f|total/.test(`${type} ${ref.toLowerCase()}`)) continue;
    const isPay = /pay|receipt|bacs|cheque|transfer|remit/.test(`${type} ${ref.toLowerCase()}`);
    const isCredit = /credit|cn\b|crn/.test(type);
    out.push({ date: dateOf(r[c.date] ?? ""), ref, kind: isPay ? "payment" : amt < 0 || isCredit ? "credit" : "invoice", amount: Math.abs(amt) });
  }
  return out;
}

export type HubInv = { id: number; reference: string | null; kind: string; gross: number; left: number; status: string; issueDate: string | null; number: string | null };
export type Row = { status: "ok" | "differs" | "not_in_hub" | "paid_in_hub" | "void_in_hub" | "not_on_statement"; ref: string; date: string | null;
  theirs: number | null; ours: number | null; invoiceId: number | null; note: string };

const key = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^(inv|invoice|si|cn|crn)(?=\d)/, "").replace(/^0+(?=\d)/, "");

/** Line by line: theirs against ours, then our unpaid ones they don't list, and both balances. */
export function compareStatement(lines: StLine[], hub: HubInv[]) {
  const byRef = new Map<string, HubInv>();
  for (const h of hub) { const k = key(h.reference); if (k && !byRef.has(k)) byRef.set(k, h); }
  const seen = new Set<number>();
  const rows: Row[] = [];
  for (const l of lines.filter(x => x.kind !== "payment")) {
    const h = byRef.get(key(l.ref));
    const theirs = l.kind === "credit" ? -l.amount : l.amount;
    if (!h) { rows.push({ status: "not_in_hub", ref: l.ref, date: l.date, theirs, ours: null, invoiceId: null, note: l.kind === "credit" ? "Credit note not in the Hub" : "Not in the Hub: ask for a copy, or it may still be in Emailed in" }); continue; }
    seen.add(h.id);
    const ours = h.kind === "credit" ? -h.gross : h.gross;
    const base = { ref: l.ref, date: l.date, theirs, ours, invoiceId: h.id };
    if (h.status === "void") rows.push({ ...base, status: "void_in_hub", note: "Void in the Hub" });
    else if (Math.abs(Math.abs(ours) - Math.abs(theirs)) > 0.01) rows.push({ ...base, status: "differs", note: `Different amount (£${Math.abs(theirs - ours).toFixed(2)})` });
    else if (h.kind !== "credit" && h.left <= 0.004) rows.push({ ...base, status: "paid_in_hub", note: "Paid in the Hub: send them the remittance" });
    else rows.push({ ...base, status: "ok", note: "Matches" });
  }
  const dates = lines.map(l => l.date).filter((d): d is string => !!d).sort();
  for (const h of hub) {
    if (seen.has(h.id) || h.status === "void" || h.kind === "credit" || h.left <= 0.004) continue;
    if (dates.length && h.issueDate && h.issueDate.slice(0, 10) > dates[dates.length - 1]) continue; // after the statement's last line
    rows.push({ status: "not_on_statement", ref: h.reference ?? h.number ?? `#${h.id}`, date: h.issueDate?.slice(0, 10) ?? null, theirs: null, ours: h.gross, invoiceId: h.id, note: "Unpaid in the Hub but not on their statement" });
  }
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const theirBalance = r2(lines.reduce((s, l) => s + (l.kind === "invoice" ? l.amount : -l.amount), 0));
  const ourBalance = r2(hub.filter(h => h.status !== "void").reduce((s, h) => s + (h.kind === "credit" ? 0 : h.left), 0));
  return { rows, theirBalance, ourBalance, problems: rows.filter(r => r.status !== "ok").length };
}
