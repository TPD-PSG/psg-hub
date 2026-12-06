// A hire as a PDF for the client (PSG Rentals & Crew): a Hire Quote while it's a quote, a Hire
// Confirmation once confirmed. The sales-quote layout in PSG's own letterhead (PSG logo, navy,
// PSG blue). Kit grouped by category, then other charges; discounts shown as their own lines.
// An event quote (3 Dec 2026) is grouped by its sections instead, each with its subtotal, or one
// price per section when the hire says so. Never shows internal notes or what anything costs us.
import { buildQuotePDF, PSG_SALES_BRAND, type QuoteForPdf } from "@/lib/quotePdf";
import { fetchLogoAsset } from "@/lib/exports";
import { hireTotals, hasOwnDates, chargedFor, plural, type PricedLine, type SectionDates } from "@/lib/rentals";
import { fmtDate } from "@/lib/format";
import { displayOrder } from "@/lib/rentalAccessories";

export type HireForPdf = {
  number: string; title: string; status: string; clientName: string | null; clientEmail: string | null;
  outDate: string; returnDate: string; chargeDays: number | null; chargeWeeks?: number | null; rateBasis?: string | null; discountPct: number | null; vatRate: number;
  paymentTerms: string | null; customerPo: string | null; delivery: string | null; deliveryTo: string | null;
  validUntil: string | null; terms: string | null; quoteSentAt: string | null; createdAt: string;
  createdBy: { name: string } | null; production: { name: string } | null;
  entity: QuoteForPdf["entity"];
  lines: (PricedLine & { note: string | null; productId?: number; accessoryOf?: number | null; product: { name: string; category: string | null } })[];
  charges: { description: string; quantity: number; unitPrice: number; sectionId?: number | null; crewRole?: string | null }[];
  sections?: (SectionDates & { name: string })[] | null; pdfDetail?: string | null;
};

const short = (iso: Date | string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export function hireToQuote(h: HireForPdf): QuoteForPdf {
  const t = hireTotals(h);
  const daysLabel = h.rateBasis === "week" ? plural(t.weeks, "week") : plural(t.days, "day");
  const lines: QuoteForPdf["lines"] = [];
  const secs = h.sections ?? [];
  // Each product with its accessories straight under it; an accessory is free and shows no price
  const order = displayOrder(h.lines.map(l => ({ ...l, productId: l.productId ?? -1 }))).map(o => o.index);
  const mainOf = (l: HireForPdf["lines"][number]) => h.lines.find(m => m.accessoryOf == null && m.productId === l.accessoryOf && m.sectionId === l.sectionId);
  const accLine = (l: HireForPdf["lines"][number], section: string | null): QuoteForPdf["lines"][number] =>
    ({ section, description: `+ ${l.product.name}${l.note ? ` (${l.note})` : ""}, included`, quantity: l.quantity, unit: "each", unitCost: 0, unitPrice: 0, kind: "kit", hidePrice: true });
  if (secs.length) {
    // Event quote: a heading per section (with its own dates when it has them), kit then its charges
    const label = new Map(secs.map(s => [s.id, hasOwnDates(s) ? `${s.name} (${short(s.outDate!)} – ${short(s.returnDate!)})` : s.name]));
    const head = (sid: number | null | undefined) => (sid != null && label.has(sid) ? label.get(sid)! : null);
    const secOrder = [...secs.map(s => s.id as number | null), null];
    for (const sid of secOrder) {
      order.forEach(i => {
        const l = h.lines[i];
        if ((l.sectionId != null && label.has(l.sectionId) ? l.sectionId : null) !== sid) return;
        const p = t.priced[i], sec = head(sid) ?? "Kit";
        if (l.accessoryOf != null) { lines.push(accLine(l, sec)); return; }
        lines.push({ section: sec, description: `${l.product.name}${l.note ? ` (${l.note})` : ""} · ${chargedFor(p)}`, quantity: l.quantity, unit: "each", unitCost: 0, unitPrice: p.each, kind: "kit" });
        if (p.off) lines.push({ section: sec, description: `Discount on ${l.product.name} (${l.discountPct}%)`, quantity: 1, unit: "each", unitCost: 0, unitPrice: -p.off, kind: "discount" });
      });
      for (const c of h.charges) {
        if ((c.sectionId != null && label.has(c.sectionId) ? c.sectionId : null) !== sid) continue;
        const crew = /^crew:/i.test(c.description);
        lines.push({ section: head(sid) ?? (crew ? "Crew" : "Other charges"), description: c.description, quantity: c.quantity, unit: c.crewRole ? "day" : "each", unitCost: 0, unitPrice: c.unitPrice, kind: crew ? "labour" : "charge" });
      }
    }
    if (t.hireDiscount) lines.push({ section: null, description: `Discount: ${h.discountPct}% off the kit`, quantity: 1, unit: "each", unitCost: 0, unitPrice: -t.hireDiscount, kind: "discount" });
  } else order.forEach(i => {
    const l = h.lines[i], p = t.priced[i];
    if (l.accessoryOf != null) { const m = mainOf(l); lines.push(accLine(l, (m ?? l).product.category || "Kit")); return; }
    lines.push({ section: l.product.category || "Kit", description: `${l.product.name}${l.note ? ` (${l.note})` : ""} · ${chargedFor(p)}`, quantity: l.quantity, unit: "each", unitCost: 0, unitPrice: p.each, kind: "kit" });
    if (p.off) lines.push({ section: l.product.category || "Kit", description: `Discount on ${l.product.name} (${l.discountPct}%)`, quantity: 1, unit: "each", unitCost: 0, unitPrice: -p.off, kind: "discount" });
  });
  // The hire's discount sits on its own after the kit (no heading of its own)
  if (!secs.length && t.hireDiscount) lines.push({ section: null, description: `Hire discount: ${h.discountPct}% off the kit`, quantity: 1, unit: "each", unitCost: 0, unitPrice: -t.hireDiscount, kind: "discount" });
  if (!secs.length) for (const c of h.charges) {
    // A crew line from the quote: people × days at a day's price each
    if (c.crewRole) { lines.push({ section: "Crew", description: c.description, quantity: c.quantity, unit: "day", unitCost: 0, unitPrice: c.unitPrice, kind: "labour" }); continue; }
    const transport = /transport|deliver|collect|van|truck/i.test(c.description);
    lines.push({ section: transport ? "Transport" : "Other charges", description: c.description, quantity: c.quantity, unit: "each", unitCost: 0, unitPrice: c.unitPrice, kind: transport ? "transport" : "charge" });
  }
  const confirmed = !["quote", "cancelled"].includes(h.status);
  return {
    kind: confirmed ? "Hire Confirmation" : "Hire Quote",
    number: h.number, title: h.title, vatRate: h.vatRate,
    showSubtotals: secs.length > 0, pdfDetail: secs.length && h.pdfDetail === "sections" ? "items" : "lines",
    validUntil: confirmed ? null : h.validUntil, terms: h.terms,
    createdAt: h.createdAt, sentAt: h.quoteSentAt,
    termsPage: h.status === "cancelled" ? null : h.entity?.rentalTerms ?? null, // the space's T&Cs, last page of quotes and confirmations
    extraLines: [`Kit out ${fmtDate(h.outDate)}, back ${fmtDate(h.returnDate)}: ${daysLabel} charged${h.production ? ` · for ${h.production.name}` : ""}`],
    entity: h.entity,
    customerPo: h.customerPo, paymentTerms: h.paymentTerms, dueDate: null, // the hire's dates are in the line under the totals
    shippingMethod: h.delivery === "delivery" ? "Delivered by us" : h.delivery === "collection" ? "Client collection" : null,
    shipTo: h.delivery === "delivery" ? h.deliveryTo : h.delivery === "collection" ? `Collect from ${h.entity?.name ?? "our warehouse"}` : null,
    createdBy: h.createdBy,
    client: h.clientName ? { name: h.clientName, billingName: null, billingAddress: null, address: null, billingEmail: h.clientEmail } : null,
    lines,
  };
}

export async function hirePdfUrl(h: HireForPdf) {
  const q = hireToQuote(h), brand = PSG_SALES_BRAND; // PSG Rentals & Crew is part of PSG: PSG's letterhead
  const logo = await fetchLogoAsset(brand.logoUrl ?? undefined);
  return URL.createObjectURL(buildQuotePDF(q, logo, brand).output("blob"));
}
export async function downloadHirePDF(h: HireForPdf) {
  const q = hireToQuote(h), brand = PSG_SALES_BRAND; // PSG Rentals & Crew is part of PSG: PSG's letterhead
  const logo = await fetchLogoAsset(brand.logoUrl ?? undefined);
  buildQuotePDF(q, logo, brand).save(`${h.number} ${h.title}.pdf`.replace(/[\\/:*?"<>|]/g, "-"));
}
