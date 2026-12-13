// Sage 50 export (6 Dec 2026): the plain rules, no database, so tests call them directly.
// Sage 50 Accounts takes an "Audit trail transactions" CSV (File › Import): one row per transaction.
// Types used: SI sales invoice, SC sales credit, PI purchase invoice, PC purchase credit, SR sales
// receipt, PP purchase payment, BP bank payment (a paid expense, 7 Dec 2026). Dates dd/mm/yyyy; amounts in pounds to 2 places, never negative.
import { toCsv } from "./csv.ts";

export const SAGE_HEADER = ["Type", "Account Reference", "Nominal A/C Ref", "Department Code", "Date", "Reference", "Details", "Net Amount", "Tax Code", "Tax Amount", "Exchange Rate", "Extra Reference", "User Name", "Project Refn", "Cost Code Refn"];

export type SageSettings = { salesNominal: string; purchaseNominal: string; bankNominal: string; department: string; standardTax: string; zeroTax: string; noVatTax: string; badDebtNominal: string };
export const SAGE_DEFAULTS: SageSettings = { salesNominal: "4000", purchaseNominal: "5000", bankNominal: "1200", department: "0", standardTax: "T1", zeroTax: "T0", noVatTax: "T9", badDebtNominal: "8100" };

/** Sage 50 account codes: up to 8 letters or numbers, upper case. */
export const ACCOUNT_REF_MAX = 8;
export const goodAccountRef = (r: string | null | undefined) => !!r && /^[A-Z0-9]{1,8}$/.test(r);
export function cleanAccountRef(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return s ? s.slice(0, ACCOUNT_REF_MAX) : null;
}
export const goodNominal = (v: string) => /^\d{4,8}$/.test(v);
export const goodTaxCode = (v: string) => /^T\d{1,2}$/.test(v);

const r2 = (n: number) => Math.round(n * 100) / 100;
export const sageDate = (d: Date | string) => {
  const x = new Date(d);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(x.getUTCDate())}/${p(x.getUTCMonth() + 1)}/${x.getUTCFullYear()}`;
};
/** Standard rate (T1) when there's VAT, zero rate (T0) when there isn't. */
export const taxCodeFor = (vat: number, s: SageSettings) => (Math.abs(vat) >= 0.005 ? s.standardTax : s.zeroTax);

/** A line's VAT rate as Sage's tax code (round 5 audit, 13 Dec 2026): 20% standard, 5% reduced (T5),
 *  0% zero rated, exempt (-1 on our lines) T2. */
export const taxCodeForRate = (rate: number, s: SageSettings) => (rate < 0 ? "T2" : rate === 0 ? s.zeroTax : Math.abs(rate - 5) < 0.001 ? "T5" : s.standardTax);

export type SageRow = { type: "SI" | "SC" | "PI" | "PC" | "SR" | "PP" | "BP" | "BR"; account: string; nominal: string; date: Date | string; reference: string; details: string; net: number; taxCode: string; tax: number; extra?: string };

/**
 * An invoice or credit note, split into one row per nominal code and VAT rate when its lines differ.
 * Nominal code (7 Dec 2026): a line's own code, else the invoice's (for a purchase, the supplier's), else the
 * Sage settings' sales or purchase code.
 */
export function invoiceRows(inv: {
  type: "sales" | "purchase"; kind: string; account: string; date: Date | string; reference: string; details: string; net: number; vat: number;
  nominal?: string | null;
  lines?: { quantity: number; unitPrice: number; vatRate: number; nominalCode?: string | null }[];
}, s: SageSettings): SageRow[] {
  const credit = inv.kind === "credit";
  const type = inv.type === "sales" ? (credit ? "SC" : "SI") : (credit ? "PC" : "PI");
  const nominal = inv.nominal || (inv.type === "sales" ? s.salesNominal : s.purchaseNominal);
  const base = { type, account: inv.account, date: inv.date, reference: inv.reference, details: inv.details } as const;
  const groups = new Map<string, { nominal: string; rate: number; net: number }>();
  for (const l of inv.lines ?? []) {
    const code = l.nominalCode || nominal, k = `${code}|${l.vatRate}`;
    const g = groups.get(k) ?? { nominal: code, rate: l.vatRate, net: 0 };
    g.net = r2(g.net + l.quantity * l.unitPrice);
    groups.set(k, g);
  }
  if (groups.size <= 1) {
    const only = [...groups.values()][0];
    const vat = r2(Math.abs(inv.vat));
    const taxCode = only && (vat >= 0.005 ? only.rate > 0 : only.rate <= 0) ? taxCodeForRate(only.rate, s) : taxCodeFor(inv.vat, s);
    return [{ ...base, nominal: only?.nominal ?? nominal, net: r2(Math.abs(inv.net)), taxCode, tax: vat }];
  }
  // More than one code or rate: one row each, each with its own rate's VAT; any penny of rounding goes on
  // the row with the most VAT, so the rows add up to the invoice exactly and a zero-rated row never gets VAT
  const list = [...groups.values()].sort((a, b) => b.rate - a.rate || a.nominal.localeCompare(b.nominal));
  const taxes = list.map(g => (g.rate > 0 ? r2(Math.abs(g.net) * g.rate / 100) : 0));
  const diff = r2(Math.abs(inv.vat) - taxes.reduce((t, x) => r2(t + x), 0));
  if (Math.abs(diff) >= 0.005) {
    const big = taxes.indexOf(Math.max(...taxes));
    taxes[big] = Math.max(0, r2(taxes[big] + diff));
  }
  return list.map((g, i) => ({ ...base, nominal: g.nominal, net: r2(Math.abs(g.net)), taxCode: taxCodeForRate(g.rate, s), tax: taxes[i] }));
}

/** A paid expense (7 Dec 2026): a bank payment (BP) from the bank to its nominal code, with its VAT. */
export const expenseRow = (e: { id: number; date: Date | string; details: string; net: number; vat: number; nominal: string }, s: SageSettings): SageRow => ({
  type: "BP", account: s.bankNominal, nominal: e.nominal, date: e.date, reference: `EXP${e.id}`, details: e.details,
  net: r2(Math.abs(e.net)), taxCode: taxCodeFor(e.vat, s), tax: r2(Math.abs(e.vat)),
});

/** A Wise line coded straight to the books (13 Dec 2026): money out a bank payment (BP), money in a bank
 *  receipt (BR), with the VAT choice Finance made. */
export const bankLineRow = (l: { id: number; direction: string; date: Date | string; details: string; amount: number; vat: number; nominal: string; tax: string }, s: SageSettings): SageRow => ({
  type: l.direction === "in" ? "BR" : "BP", account: s.bankNominal, nominal: l.nominal, date: l.date, reference: `WISE${l.id}`, details: l.details.slice(0, 60),
  net: r2(Math.abs(l.amount - l.vat)), taxCode: l.tax === "standard" ? s.standardTax : l.tax === "zero" ? s.zeroTax : l.tax === "exempt" ? "T2" : s.noVatTax, tax: r2(Math.abs(l.vat)),
});

/** A payment in (SR) or out (PP), to or from the bank, outside the scope of VAT. */
export const paymentRow = (p: { type: "sales" | "purchase"; account: string; date: Date | string; reference: string; amount: number; method?: string | null }, s: SageSettings): SageRow => ({
  type: p.type === "sales" ? "SR" : "PP", account: p.account, nominal: s.bankNominal, date: p.date, reference: p.reference,
  details: p.type === "sales" ? `Payment received${p.method ? ` (${p.method})` : ""}` : `Payment made${p.method ? ` (${p.method})` : ""}`,
  net: r2(p.amount), taxCode: s.noVatTax, tax: 0,
});

/** The file Sage imports: invoices and credits first, then payments, so each payment has its invoice. */
export function sageCsv(rows: SageRow[], s: SageSettings, user = "") {
  const order = { SI: 0, SC: 1, PI: 2, PC: 3, SR: 4, PP: 5, BP: 6, BR: 7 };
  const sorted = [...rows].sort((a, b) => order[a.type] - order[b.type] || new Date(a.date).getTime() - new Date(b.date).getTime());
  return toCsv(SAGE_HEADER, sorted.map(r => [
    r.type, r.account, r.nominal, s.department, sageDate(r.date), r.reference.slice(0, 30), r.details.replace(/\s+/g, " ").slice(0, 60),
    r.net.toFixed(2), r.taxCode, r.tax.toFixed(2), "", (r.extra ?? "").slice(0, 30), user.slice(0, 30), "", "",
  ])).replace(/^﻿/, ""); // Sage reads plain text: no BOM
}

// ── Corrections (13 Dec 2026) ───────────────────────────────────────────────────────────────────
// Sage 50's import only adds. An invoice changed after it went to Sage gets entries for the difference
// ("3140 ADJ": an invoice for more, a credit for less, per nominal code and VAT rate). If its client or
// date changed, a difference can't fix it, so the old entries are reversed and the new ones go in again.
// Voiding one reverses it in full.
const FLIP = { SI: "SC", SC: "SI", PI: "PC", PC: "PI" } as const;
type InvType = keyof typeof FLIP;
const isInvType = (t: string): t is InvType => t in FLIP;
const signOf = (t: InvType) => (t === "SI" || t === "PI" ? 1 : -1);

/** The entries that cancel these ones out (same accounts and codes, the opposite type). */
export function reversalRows(rows: SageRow[], o: { reference: string; details: string; date: Date | string }): SageRow[] {
  return rows.filter(r => isInvType(r.type)).map(r => ({ ...r, type: FLIP[r.type as InvType], reference: o.reference, details: o.details, date: o.date }));
}

/** The entries that take Sage from `before` to `after` (both an invoice's rows from invoiceRows). */
export function adjustmentRows(before: SageRow[], after: SageRow[], o: { reference: string; details: string; date: Date | string }): SageRow[] {
  const b = before.filter(r => isInvType(r.type)), a = after.filter(r => isInvType(r.type));
  if (!b.length && !a.length) return [];
  const sales = (b[0] ?? a[0]).type.startsWith("S");
  const day = (d: Date | string) => new Date(d).toISOString().slice(0, 10);
  const moved = b.length && a.length && (b[0].account !== a[0].account || day(b[0].date) !== day(a[0].date) || (b[0].type.startsWith("S") !== a[0].type.startsWith("S")));
  if (moved) return [...reversalRows(b, o), ...a.map(r => ({ ...r, reference: o.reference, details: o.details }))];
  const sums = new Map<string, { account: string; nominal: string; taxCode: string; net: number; tax: number; extra?: string }>();
  const add = (r: SageRow, k: number) => {
    const key = `${r.nominal}|${r.taxCode}`;
    const g = sums.get(key) ?? { account: r.account, nominal: r.nominal, taxCode: r.taxCode, net: 0, tax: 0, extra: r.extra };
    const sg = signOf(r.type as InvType) * k;
    g.net = r2(g.net + sg * r.net); g.tax = r2(g.tax + sg * r.tax);
    sums.set(key, g);
  };
  b.forEach(r => add(r, -1)); a.forEach(r => add(r, 1));
  const out: SageRow[] = [];
  const row = (g: { account: string; nominal: string; taxCode: string; extra?: string }, net: number, tax: number, up: boolean): SageRow => ({
    type: sales ? (up ? "SI" : "SC") : (up ? "PI" : "PC"), account: g.account, nominal: g.nominal, taxCode: g.taxCode,
    net: r2(Math.abs(net)), tax: r2(Math.abs(tax)), reference: o.reference, details: o.details, date: o.date, extra: g.extra,
  });
  for (const g of sums.values()) {
    const n = Math.abs(g.net) >= 0.005 ? g.net : 0, t = Math.abs(g.tax) >= 0.005 ? g.tax : 0;
    if (!n && !t) continue;
    // Net and VAT moving opposite ways (a VAT rate fix): one entry each, as Sage takes no minus amounts
    if (n && t && Math.sign(n) !== Math.sign(t)) { out.push(row(g, n, 0, n > 0), row(g, 0, t, t > 0)); continue; }
    out.push(row(g, n, t, (n || t) > 0));
  }
  return out;
}

/** The closed-books date (13 Dec 2026): anything dated on or before it can be changed only by an admin. */
export const inClosedPeriod = (date: Date | string | null | undefined, closedUpTo: string | null | undefined) =>
  !!date && !!closedUpTo && /^\d{4}-\d{2}-\d{2}$/.test(closedUpTo) && new Date(date).toISOString().slice(0, 10) <= closedUpTo;

// ── Write-offs (13 Dec 2026) ────────────────────────────────────────────────────────────────────
/** UK VAT bad debt relief: claimable 6 months after the later of the supply (invoice) date and when it was due. */
export function vatReliefFrom(issueDate: Date | string | null | undefined, dueDate: Date | string | null | undefined): Date | null {
  const ds = [issueDate, dueDate].filter(Boolean).map(d => new Date(d as string | Date));
  if (!ds.length) return null;
  const later = new Date(Math.max(...ds.map(d => d.getTime())));
  const out = new Date(later);
  out.setUTCMonth(out.getUTCMonth() + 6);
  return out;
}

/**
 * A bad debt written off: a sales credit to the bad debt code, clearing what the client owes. With VAT
 * relief (6+ months overdue) its VAT share is reclaimed (taxCode with VAT); without, the whole amount goes
 * with no VAT (the VAT stays paid until relief can be claimed).
 */
export function writeOffRow(w: { account: string; date: Date | string; reference: string; amount: number; invNet: number; invVat: number; vatRelief: boolean }, s: SageSettings): SageRow {
  const gross = r2(w.invNet + w.invVat);
  const tax = w.vatRelief && gross > 0 && Math.abs(w.invVat) >= 0.005 ? r2(w.amount * w.invVat / gross) : 0;
  return { type: "SC", account: w.account, nominal: s.badDebtNominal, date: w.date, reference: `${w.reference} W/O`.slice(0, 30), details: `Bad debt written off: ${w.reference}`,
    net: r2(w.amount - tax), taxCode: tax ? s.standardTax : s.noVatTax, tax };
}

// ── New accounts (13 Dec 2026) ────────────────────────────────────────────────────────────────
// A client or supplier with no Sage account code yet is set up in Sage by the same export: the Hub picks a
// code the way Sage does (the first 8 letters and numbers of the name), and the export adds Sage's own
// customer or supplier record file, imported before the transactions.

/** A free code made from their name, like Sage's own: "1st Containers (UK) Ltd" → 1STCONTA. If it's
 *  taken, the end becomes a number: 1STCONT1, 1STCONT2 … 1STCO10. Null if the name has no letters or numbers. */
export function suggestAccountRef(name: string, taken: Set<string>): string | null {
  const base = name.toUpperCase().replace(/&/g, "AND").replace(/[^A-Z0-9]/g, "").slice(0, ACCOUNT_REF_MAX);
  if (!base) return null;
  if (!taken.has(base)) return base;
  for (let n = 1; n < 1000; n++) {
    const tail = String(n);
    const ref = base.slice(0, ACCOUNT_REF_MAX - tail.length) + tail;
    if (!taken.has(ref)) return ref;
  }
  return null;
}

/** The same business written two ways ("Valda Energy Limited", "valda energy ltd") count as one name. */
export function sameName(a: string, b: string): boolean {
  const tidy = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/\b(limited|ltd|plc|llp|uk|the|company|co)\b/g, "").replace(/[^a-z0-9]/g, "");
  const x = tidy(a), y = tidy(b);
  return !!x && x === y;
}

const POSTCODE = /\b([A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2})\b/i;
/** A typed address into Sage's lines: street 1, street 2, town, county, postcode. Lines split on new lines
 *  (or commas when it's all on one line); a UK postcode anywhere is taken out to its own box. */
export function splitAddress(text: string | null | undefined): { street1: string; street2: string; town: string; county: string; postcode: string } {
  let t = (text ?? "").trim();
  let postcode = "";
  const m = t.match(POSTCODE);
  if (m) { postcode = m[1].toUpperCase().replace(/\s+/g, " "); if (!postcode.includes(" ")) postcode = postcode.slice(0, -3) + " " + postcode.slice(-3); t = t.replace(m[0], ""); }
  const parts = t.split(/\r?\n/).length > 1 ? t.split(/\r?\n/) : t.split(",");
  const lines = parts.map(p => p.replace(/^[\s,]+|[\s,]+$/g, "")).filter(Boolean);
  // Street lines first, then town, then county when there are four or more lines; extra street lines fold into street 2
  const county = lines.length >= 4 ? lines.pop()! : "";
  const town = lines.length > 1 ? lines.pop()! : "";
  const [street1 = "", ...more] = lines;
  return { street1, street2: more.join(", "), town, county, postcode };
}

export type SageAccount = { ref: string; name: string; address?: string | null; contact?: string | null; phone?: string | null; email?: string | null; website?: string | null; termsDays?: number | null; nominal?: string | null };

/** Sage's "Customer record" / "Supplier record" import columns: the first 28 of Sage's own template (the rest left blank). */
export const SAGE_RECORD_HEADER = ["Account Reference", "Account Name", "Street 1", "Street 2", "Town", "County", "Postcode", "Contact Name", "Telephone Number", "Fax Number",
  "Analysis 1", "Analysis 2", "Analysis 3", "Department", "VAT Reg No", "MTD Turnover", "YTD Turnover", "Last Year", "Credit Limit", "Terms Text",
  "Due Days", "Settlement Discount", "Default Nominal", "Tax Code", "Trade Contact", "Telephone 2", "EMail", "WWW"];

/** One file of new customer or supplier records for Sage (File › Import › Customer/Supplier records). */
export function sageAccountsCsv(accounts: SageAccount[]): string {
  return toCsv(SAGE_RECORD_HEADER, accounts.map(a => {
    const ad = splitAddress(a.address);
    const cut = (v: string | null | undefined, n: number) => (v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
    const days = a.termsDays ?? 30;
    return [a.ref, cut(a.name, 60), cut(ad.street1, 60), cut(ad.street2, 60), cut(ad.town, 60), cut(ad.county, 60), cut(ad.postcode, 60), cut(a.contact, 30), cut(a.phone, 30), "",
      "", "", "", "", "", "", "", "", "", `${days} days`,
      String(days), "", a.nominal && goodNominal(a.nominal) ? a.nominal : "", "", cut(a.contact, 30), "", cut(a.email, 255), cut(a.website, 255)];
  })).replace(/^﻿/, ""); // Sage reads plain text: no BOM
}
