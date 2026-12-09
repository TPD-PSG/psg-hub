// Storage, stage 2 (9 Dec 2026): a storage quote as a PDF, in PSG's letterhead (the sales-quote layout),
// with the storage terms on their own last page. Built in the browser like the hire quotes.
import { buildQuotePDF, PSG_SALES_BRAND, type QuoteForPdf } from "@/lib/quotePdf";
import { fetchLogoAsset } from "@/lib/exports";
import { isKind, KINDS } from "@/lib/storageCore";
import { gbp, quoteLines, quoteMoney, staffCost, type QuoteData } from "@/lib/storageBookingCore";

export function storageQuoteForPdf(q: QuoteData): QuoteForPdf {
  const m = quoteMoney(q);
  const name = (k: string) => (isKind(k) ? KINDS[k].label : k);
  const confirmed = ["confirmed", "live", "ending", "ended"].includes(q.status);
  const lines: QuoteForPdf["lines"] = q.spaces.map(s => ({
    section: "Storage (minimum term)", description: `${s.code} · ${name(s.kind)}${s.top ? " (top of a stack)" : ""}, per week`,
    quantity: q.minWeeks, unit: "week", unitCost: 0, unitPrice: s.weeklyRate, kind: "storage",
  }));
  if (m.discount) lines.push({ section: "Storage (minimum term)", description: `Long-term discount, ${q.discountPct}%`, quantity: q.minWeeks, unit: "week", unitCost: 0, unitPrice: -m.discount, kind: "discount" });
  if (m.unloading) lines.push({ section: "Staff", description: `Unloading in: ${q.unloadStaff} staff × ${Math.max(q.unloadHours, q.minCallHours)} hours at ${gbp(q.staffRate)} an hour`, quantity: 1, unit: null, unitCost: 0, unitPrice: m.unloading, kind: "staff" });
  if (m.loadOut) lines.push({ section: "Staff", description: `Loading out (estimate, charged at actual hours): ${q.loadOutStaff} staff × ${Math.max(q.loadOutHours, q.minCallHours)} hours`, quantity: 1, unit: null, unitCost: 0, unitPrice: staffCost(q.loadOutStaff, q.loadOutHours, q.staffRate, q.minCallHours), kind: "staff" });
  return {
    kind: confirmed ? "Storage Confirmation" : "Storage Quote", number: q.number, title: `Storage${q.forWhat ? `: ${q.forWhat}` : ""}`, vatRate: 20, showSubtotals: true,
    validUntil: null, terms: null, createdAt: q.quoteSentAt ?? new Date().toISOString(), sentAt: q.quoteSentAt, termsPage: q.terms,
    extraLines: quoteLines(q, m).map(([a, b]) => `${a}: ${b}`),
    entity: null, client: q.client ? { name: q.client, billingName: null, billingAddress: null, address: null, billingEmail: null } : null,
    lines,
  };
}
export async function downloadStorageQuotePDF(q: QuoteData) {
  const logo = await fetchLogoAsset(PSG_SALES_BRAND.logoUrl ?? undefined);
  buildQuotePDF(storageQuoteForPdf(q), logo, PSG_SALES_BRAND).save(`${q.number} storage quote.pdf`);
}
