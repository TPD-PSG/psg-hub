// A hire as a PDF for the client (PSG Rentals & Crew): a Hire Quote while it's a quote, a Hire
// Confirmation once confirmed. The sales-quote layout in PSG's own letterhead (PSG logo, navy,
// PSG blue). Kit grouped by category, then other charges; discounts shown as their own lines.
// An event quote (3 Dec 2026) is grouped by its sections instead, each with its subtotal, or one
// price per section when the hire says so. Never shows internal notes or what anything costs us.
// A crew job (8 Dec 2026) is a Crew Quote laid out like Flex: a heading for each day with its total,
// each role under it with its call time, hours, rate and price an hour (or a day).
import { buildQuotePDF, PSG_SALES_BRAND, type QuoteForPdf } from "@/lib/quotePdf";
import { fetchLogoAsset } from "@/lib/exports";
import { hireTotals, hasOwnDates, chargedFor, plural, type PricedLine, type SectionDates } from "@/lib/rentals";
import { fmtDate } from "@/lib/format";
import { displayOrder } from "@/lib/rentalAccessories";
import { hoursBetween } from "@/lib/crewLines";

export type HireForPdf = {
  number: string; title: string; status: string; clientName: string | null; clientEmail: string | null; clientAddress?: string | null;
  outDate: string; returnDate: string; chargeDays: number | null; chargeWeeks?: number | null; rateBasis?: string | null; discountPct: number | null; dealPrice?: number | null; vatRate: number;
  paymentTerms: string | null; customerPo: string | null; delivery: string | null; deliveryTo: string | null;
  validUntil: string | null; terms: string | null; quoteSentAt: string | null; createdAt: string;
  createdBy: { name: string } | null; production: { name: string } | null;
  entity: QuoteForPdf["entity"];
  lines: (PricedLine & { note: string | null; productId?: number; accessoryOf?: number | null; product: { name: string; category: string | null } })[];
  charges: { description: string; quantity: number; unitPrice: number; sectionId?: number | null; crewRole?: string | null; crewPeople?: number | null; crewDays?: number | null;
    crewDate?: string | null; crewStart?: string | null; crewEnd?: string | null; crewUnit?: string | null; crewDayUnits?: number | null; crewActivity?: string | null }[];
  kind?: string | null; // hire | crew
  sections?: (SectionDates & { name: string })[] | null; pdfDetail?: string | null;
};

type PdfCharge = HireForPdf["charges"][number];
const r2 = (n: number) => Math.round(n * 100) / 100;
const iso = (d: Date | string) => new Date(d).toISOString().slice(0, 10);
const addDay = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const dmy = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
/** "Sat 27th June", as Flex heads a day */
export const dayHeading = (d: string) => {
  const t = new Date(`${d}T00:00:00Z`);
  return `${t.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" })} ${ordinal(t.getUTCDate())} ${t.toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" })}`;
};
/** A crew line's first day: its own, else its section's, else the hire's */
const crewFirst = (h: HireForPdf, c: PdfCharge) => iso(c.crewDate ?? h.sections?.find(s => s.id === c.sectionId)?.outDate ?? h.outDate);
/** The hours, the rate's name and the price an hour (or a day) shown for a crew line */
// Time is the hours for an hourly line; for a line by the day (freelancers) it's the days charged for
// that day, 1, 0.5 or 1.5 (Toby, 8 Dec 2026), so Qty × Time × Rate reads straight across
/** A kit hire's crew line on the PDF: by the day, Qty is people × days and Time the days charged for each */
function crewLineShown(c: PdfCharge) {
  if (c.crewUnit === "hour") return { quantity: c.quantity, unitPrice: c.unitPrice, ...(c.crewStart ? crewShown(c) : {}) };
  const u = c.crewDayUnits ?? 1;
  return u === 1 ? { quantity: c.quantity, unitPrice: c.unitPrice, ...(c.crewStart ? crewShown(c) : {}) } : { quantity: r2(c.quantity / u), unitPrice: r2(c.unitPrice * u), ...crewShown(c, u) };
}
function crewShown(c: PdfCharge, part = 1) {
  const hours = hoursBetween(c.crewStart, c.crewEnd), hourly = c.crewUnit === "hour" && !!hours;
  return hourly ? { time: hours, rateLabel: "Hourly Rate", showPrice: r2(c.unitPrice / hours!) } : { time: part, rateLabel: "Day Rate", showPrice: c.unitPrice };
}
const callLine = (c: PdfCharge, from: string, to: string) => {
  const t = c.crewStart && c.crewEnd ? ` ${c.crewStart} - ${c.crewEnd}` : "";
  return from === to ? `${dmy(from)}${t}` : `${dmy(from)} – ${dmy(to)}${t}`;
};

/** A crew job's lines: each crew line on each of its days, under that day's heading (a half day last when it ends in one) */
function crewJobLines(h: HireForPdf): QuoteForPdf["lines"] {
  const rows: { date: string; order: number; line: QuoteForPdf["lines"][number] }[] = [];
  h.charges.forEach((c, order) => {
    if (!c.crewRole) return;
    const first = crewFirst(h, c), days = c.crewDays ?? 1, people = c.crewPeople ?? 1;
    for (let i = 0, left = days; left > 0; i++, left -= 1) {
      // Days charged for the day: ½ a half day, 1½ a long day (8 Dec 2026), shown as its Time; the day's heading says what they're doing
      const d = addDay(first, i), part = (left >= 1 ? 1 : 0.5) * (c.crewDayUnits ?? 1);
      rows.push({ date: d, order, line: { section: dayHeading(d) + (c.crewActivity ? ` · ${c.crewActivity}` : ""), sectionTotalLabel: dayHeading(d), description: `${c.crewRole}\n${callLine(c, d, d)}`, quantity: people, unit: "day", unitCost: 0, unitPrice: r2(c.unitPrice * part), kind: "crew", ...crewShown(c, part) } });
    }
  });
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);
  const lines = rows.map(x => x.line);
  // Travel is by the mile (Toby, 8 Dec 2026): the miles, at a price a mile
  for (const c of h.charges) if (!c.crewRole) {
    const travel = /^Travel(:|$)/.test(c.description);
    lines.push({ section: travel ? "Travel" : "Other charges", description: travel ? c.description.replace(/^Travel:?\s*/, "") || "Mileage" : c.description, quantity: c.quantity, unit: travel ? "mile" : "each", unitCost: 0, unitPrice: c.unitPrice, kind: travel ? "travel" : "charge" });
  }
  return lines;
}

const short = (iso: Date | string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** A crew line on a kit hire: its text, then its days and times when it has its own */
function crewDescription(h: HireForPdf, c: PdfCharge) {
  if (!c.crewDate && !c.crewStart) return c.description;
  const first = crewFirst(h, c), last = addDay(first, Math.max(1, Math.ceil(c.crewDays ?? 1)) - 1);
  return `${c.description}\n${callLine(c, first, last)}`;
}

/** A deal price (17 Dec 2026): the difference from the worked-out price, last on the quote, so the total is the deal */
function dealLine(t: ReturnType<typeof hireTotals>): QuoteForPdf["lines"] {
  return t.deal ? [{ section: null, description: "Deal price for the whole hire", quantity: 1, unit: "each", unitCost: 0, unitPrice: t.deal, kind: "discount" }] : [];
}

export function hireToQuote(h: HireForPdf): QuoteForPdf {
  if (h.kind === "crew") return crewJobToQuote(h);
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
        lines.push({ section: head(sid) ?? (crew ? "Crew" : "Other charges"), description: c.crewRole ? crewDescription(h, c) : c.description, unit: c.crewRole ? "day" : "each", unitCost: 0, kind: crew ? "crew" : "charge", ...(c.crewRole ? crewLineShown(c) : { quantity: c.quantity, unitPrice: c.unitPrice }) });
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
    if (c.crewRole) { lines.push({ section: "Crew", description: crewDescription(h, c), unit: "day", unitCost: 0, kind: "crew", ...crewLineShown(c) }); continue; }
    const transport = /transport|deliver|collect|van|truck/i.test(c.description);
    lines.push({ section: transport ? "Transport" : "Other charges", description: c.description, quantity: c.quantity, unit: "each", unitCost: 0, unitPrice: c.unitPrice, kind: transport ? "transport" : "charge" });
  }
  lines.push(...dealLine(t));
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
    // The venue / site when there is one (kit hires have one since 17 Dec 2026), else where to collect from
    shipTo: h.deliveryTo ?? (h.delivery === "collection" ? `Collect from ${h.entity?.name ?? "our warehouse"}` : null),
    shipToLabel: h.deliveryTo ? "Venue / Site" : null,
    createdBy: h.createdBy,
    client: h.clientName ? { name: h.clientName, billingName: null, billingAddress: h.clientAddress ?? null, address: null, billingEmail: h.clientEmail } : null,
    lines,
  };
}

/** A crew-only job as a Crew Quote (or Crew Confirmation): day by day, like Flex */
function crewJobToQuote(h: HireForPdf): QuoteForPdf {
  const confirmed = !["quote", "cancelled"].includes(h.status);
  const from = iso(h.outDate), to = iso(h.returnDate);
  return {
    kind: confirmed ? "Crew Confirmation" : "Crew Quote",
    number: h.number, title: h.title, vatRate: h.vatRate, showSubtotals: true, pdfDetail: "lines",
    validUntil: confirmed ? null : h.validUntil, terms: h.terms, createdAt: h.createdAt, sentAt: h.quoteSentAt,
    termsPage: h.status === "cancelled" ? null : h.entity?.rentalTerms ?? null,
    extraLines: [`Crew ${from === to ? `on ${fmtDate(h.outDate)}` : `from ${fmtDate(h.outDate)} to ${fmtDate(h.returnDate)}`}${h.production ? ` · for ${h.production.name}` : ""}. Hourly rates are charged for every hour from start to finish.`],
    entity: h.entity, customerPo: h.customerPo, paymentTerms: h.paymentTerms, dueDate: null, shippingMethod: null, shipTo: h.deliveryTo, shipToLabel: "Venue / Site",
    createdBy: h.createdBy,
    client: h.clientName ? { name: h.clientName, billingName: null, billingAddress: h.clientAddress ?? null, address: null, billingEmail: h.clientEmail } : null,
    lines: [...crewJobLines(h), ...dealLine(hireTotals(h))],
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
