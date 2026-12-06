// Sage 50 export (6 Dec 2026): the plain rules, no database, so tests call them directly.
// Sage 50 Accounts takes an "Audit trail transactions" CSV (File › Import): one row per transaction.
// Types used: SI sales invoice, SC sales credit, PI purchase invoice, PC purchase credit, SR sales
// receipt, PP purchase payment. Dates dd/mm/yyyy; amounts in pounds to 2 places, never negative.
import { toCsv } from "./csv.ts";

export const SAGE_HEADER = ["Type", "Account Reference", "Nominal A/C Ref", "Department Code", "Date", "Reference", "Details", "Net Amount", "Tax Code", "Tax Amount", "Exchange Rate", "Extra Reference", "User Name", "Project Refn", "Cost Code Refn"];

export type SageSettings = { salesNominal: string; purchaseNominal: string; bankNominal: string; department: string; standardTax: string; zeroTax: string; noVatTax: string };
export const SAGE_DEFAULTS: SageSettings = { salesNominal: "4000", purchaseNominal: "5000", bankNominal: "1200", department: "0", standardTax: "T1", zeroTax: "T0", noVatTax: "T9" };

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

export type SageRow = { type: "SI" | "SC" | "PI" | "PC" | "SR" | "PP"; account: string; nominal: string; date: Date | string; reference: string; details: string; net: number; taxCode: string; tax: number; extra?: string };

/** An invoice or credit note, split by VAT rate when its lines have more than one. */
export function invoiceRows(inv: {
  type: "sales" | "purchase"; kind: string; account: string; date: Date | string; reference: string; details: string; net: number; vat: number;
  lines?: { quantity: number; unitPrice: number; vatRate: number }[];
}, s: SageSettings): SageRow[] {
  const credit = inv.kind === "credit";
  const type = inv.type === "sales" ? (credit ? "SC" : "SI") : (credit ? "PC" : "PI");
  const nominal = inv.type === "sales" ? s.salesNominal : s.purchaseNominal;
  const base = { type, account: inv.account, nominal, date: inv.date, reference: inv.reference, details: inv.details } as const;
  const rates = new Map<number, number>();
  for (const l of inv.lines ?? []) rates.set(l.vatRate, r2((rates.get(l.vatRate) ?? 0) + l.quantity * l.unitPrice));
  if (rates.size <= 1) return [{ ...base, net: r2(Math.abs(inv.net)), taxCode: taxCodeFor(inv.vat, s), tax: r2(Math.abs(inv.vat)) }];
  // More than one rate: one row each, the VAT shared so the rows add up to the invoice exactly
  const rows: SageRow[] = [];
  let vatLeft = r2(Math.abs(inv.vat));
  const list = [...rates.entries()].sort((a, b) => b[0] - a[0]);
  list.forEach(([rate, net], i) => {
    const tax = i === list.length - 1 ? vatLeft : r2(Math.abs(net) * rate / 100);
    vatLeft = r2(vatLeft - tax);
    rows.push({ ...base, net: r2(Math.abs(net)), taxCode: rate > 0 ? s.standardTax : s.zeroTax, tax });
  });
  return rows;
}

/** A payment in (SR) or out (PP), to or from the bank, outside the scope of VAT. */
export const paymentRow = (p: { type: "sales" | "purchase"; account: string; date: Date | string; reference: string; amount: number; method?: string | null }, s: SageSettings): SageRow => ({
  type: p.type === "sales" ? "SR" : "PP", account: p.account, nominal: s.bankNominal, date: p.date, reference: p.reference,
  details: p.type === "sales" ? `Payment received${p.method ? ` (${p.method})` : ""}` : `Payment made${p.method ? ` (${p.method})` : ""}`,
  net: r2(p.amount), taxCode: s.noVatTax, tax: 0,
});

/** The file Sage imports: invoices and credits first, then payments, so each payment has its invoice. */
export function sageCsv(rows: SageRow[], s: SageSettings, user = "") {
  const order = { SI: 0, SC: 1, PI: 2, PC: 3, SR: 4, PP: 5 };
  const sorted = [...rows].sort((a, b) => order[a.type] - order[b.type] || new Date(a.date).getTime() - new Date(b.date).getTime());
  return toCsv(SAGE_HEADER, sorted.map(r => [
    r.type, r.account, r.nominal, s.department, sageDate(r.date), r.reference.slice(0, 30), r.details.replace(/\s+/g, " ").slice(0, 60),
    r.net.toFixed(2), r.taxCode, r.tax.toFixed(2), "", (r.extra ?? "").slice(0, 30), user.slice(0, 30), "", "",
  ])).replace(/^﻿/, ""); // Sage reads plain text: no BOM
}
