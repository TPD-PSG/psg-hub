// PSG Rentals & Crew (replacing Flex, 27 Nov 2026): the rules for rental kit, kept free of the
// database so tests can check them directly. Every unit is serialised, cables included.
import { startFor, nextInRun, nextRef, refPrefix } from "./numberStart.ts";

export const RENTAL_CATEGORIES = ["Lighting", "Sound", "Video", "Rigging", "Power", "Cable", "Staging", "Comms", "Cases", "Consumables"] as const;
export const NO_CATEGORY = "Other";

/** How long a new quote is valid for (Toby, 8 Dec 2026): crew job quotes 3 days, kit and event quotes 14 days. */
export const QUOTE_VALID_DAYS = { crew: 3, hire: 14 } as const;
export const quoteValidDays = (kind: string | null | undefined) => (kind === "crew" ? QUOTE_VALID_DAYS.crew : QUOTE_VALID_DAYS.hire);

export const UNIT_STATUS = {
  available: "Available",
  repair: "In repair",
  lost: "Lost",
  retired: "Retired",
} as const;
export type UnitStatus = keyof typeof UNIT_STATUS;
/** Units that count towards what can go out on a hire */
export const inService = (status: string) => status === "available";

export const HIRE_STATUS = {
  quote: "Quote",
  confirmed: "Confirmed",
  out: "Out",
  returned: "Returned",
  cancelled: "Cancelled",
} as const;
export type HireStatus = keyof typeof HIRE_STATUS;
/** Hires that hold their kit for their dates. Quotes are pencilled: shown, but hold nothing. */
export const holdsKit = (status: string) => status === "confirmed" || status === "out";
export const isPencil = (status: string) => status === "quote";

/** Tidy a barcode as typed or scanned (handheld scanners often add spaces or a newline). */
/** A kit label's QR is a web address ending /k/<barcode> (so a phone camera opens the unit); every scanner reads just the barcode from it. */
const fromKitLink = (s: string) => { const m = s.match(/\/k\/([^/?#\s]+)[/?#]?[^/]*$/); if (!m) return s; try { return decodeURIComponent(m[1]); } catch { return m[1]; } };
export const cleanBarcode = (s: unknown) => (typeof s === "string" ? fromKitLink(s.trim()).replace(/\s+/g, "").toUpperCase().slice(0, 40) : "");
/** The web address a kit label's QR holds: opens the unit in the Hub, and scanners read the barcode from it. */
export const kitLabelUrl = (base: string, barcode: string) => `${base.replace(/\/$/, "")}/k/${encodeURIComponent(barcode)}`;
export const validBarcode = (s: string) => /^[A-Z0-9._\-/]{3,40}$/.test(s);

/** Next free barcodes with a prefix (RC000437, RC000438…, starting part-way up; see numberStart), skipping any already used. */
export function nextBarcodes(prefix: string, used: Iterable<string>, count: number): string[] {
  const p = prefix.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6) || "RC";
  const re = new RegExp(`^${p}(\\d+)$`);
  let max = 0;
  const taken = new Set<string>();
  for (const b of used) {
    taken.add(b);
    const m = re.exec(b);
    if (m) max = Math.max(max, Number(m[1]));
  }
  const out: string[] = [];
  for (let n = nextInRun(max, startFor(`BC:${p}`)); out.length < count; n++) {
    const b = `${p}${String(n).padStart(6, "0")}`;
    if (!taken.has(b)) out.push(b);
  }
  return out;
}

const DAY = 86_400_000;
/** Midnight UTC of the date part, so a hire's days are whole calendar days. */
export const dayOf = (d: Date | string) => {
  const x = new Date(d);
  return Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate());
};
/** Days a hire is away, counting both the out day and the return day. */
export const hireDays = (outDate: Date | string, returnDate: Date | string) => Math.max(1, Math.round((dayOf(returnDate) - dayOf(outDate)) / DAY) + 1);
/** Two hires clash when their days overlap (going out the day another comes back counts). */
export const overlaps = (aOut: Date | string, aIn: Date | string, bOut: Date | string, bIn: Date | string) =>
  dayOf(aOut) <= dayOf(bIn) && dayOf(bOut) <= dayOf(aIn);

/** A line's kit can have dates of its own (its event-quote section's), inside the hire's. */
export type DatedLine = { productId: number; quantity: number; outDate?: Date | string | null; returnDate?: Date | string | null };
export type HireForAvailability = { id: number; number?: string; title?: string; status: string; outDate: Date | string; returnDate: Date | string; lines: DatedLine[] };

/**
 * For each product, what's free across a period: in-service units minus the most any one day of
 * the period has held on other hires. Pencilled (quote) hires are counted separately, never held.
 */
export function availability(
  owned: Map<number, number>, // productId → units in service
  hires: HireForAvailability[],
  from: Date | string, to: Date | string,
  opts: { excludeHireId?: number } = {},
) {
  const days: number[] = [];
  for (let d = dayOf(from); d <= dayOf(to); d += DAY) days.push(d);
  const held = new Map<number, number[]>(), pencil = new Map<number, number[]>();
  const add = (m: Map<number, number[]>, pid: number, i: number, q: number) => {
    if (!m.has(pid)) m.set(pid, days.map(() => 0));
    m.get(pid)![i] += q;
  };
  for (const h of hires) {
    if (h.id === opts.excludeHireId || !(holdsKit(h.status) || isPencil(h.status))) continue;
    for (const l of h.lines) {
      const a = dayOf(l.outDate ?? h.outDate), b = dayOf(l.returnDate ?? h.returnDate);
      days.forEach((d, i) => { if (d >= a && d <= b) add(holdsKit(h.status) ? held : pencil, l.productId, i, l.quantity); });
    }
  }
  const ids = new Set([...owned.keys(), ...held.keys(), ...pencil.keys()]);
  const out = new Map<number, { owned: number; held: number; pencilled: number; free: number; byDay: { day: string; held: number; pencilled: number; free: number }[] }>();
  for (const pid of ids) {
    const own = owned.get(pid) ?? 0;
    const h = held.get(pid) ?? days.map(() => 0), p = pencil.get(pid) ?? days.map(() => 0);
    const byDay = days.map((d, i) => ({ day: new Date(d).toISOString().slice(0, 10), held: h[i], pencilled: p[i], free: own - h[i] }));
    out.set(pid, { owned: own, held: Math.max(0, ...h), pencilled: Math.max(0, ...p), free: own - Math.max(0, ...h), byDay });
  }
  return out;
}

/**
 * What a hire is short of: on its worst day, a product wanted by more than is free (other hires
 * only). Lines with their own dates (event-quote sections) count only on their own days.
 */
export function shortages(
  hire: { id?: number; outDate: Date | string; returnDate: Date | string; lines: DatedLine[] },
  owned: Map<number, number>, others: HireForAvailability[],
) {
  const days: number[] = [];
  for (let d = dayOf(hire.outDate); d <= dayOf(hire.returnDate); d += DAY) days.push(d);
  const need = new Map<number, number[]>();
  for (const l of hire.lines) {
    if (!need.has(l.productId)) need.set(l.productId, days.map(() => 0));
    const a = dayOf(l.outDate ?? hire.outDate), b = dayOf(l.returnDate ?? hire.returnDate), n = need.get(l.productId)!;
    days.forEach((d, i) => { if (d >= a && d <= b) n[i] += l.quantity; });
  }
  const av = availability(owned, others, hire.outDate, hire.returnDate, { excludeHireId: hire.id });
  const short: { productId: number; wanted: number; free: number; short: number }[] = [];
  for (const [pid, n] of need) {
    const own = owned.get(pid) ?? 0, byDay = av.get(pid)?.byDay;
    let worst: { wanted: number; free: number } | null = null;
    n.forEach((wanted, i) => {
      if (!wanted) return;
      const free = Math.max(0, byDay?.[i]?.free ?? own);
      if (!worst || wanted - free > worst.wanted - worst.free) worst = { wanted, free };
    });
    const w = worst as { wanted: number; free: number } | null;
    if (w && w.wanted > w.free) short.push({ productId: pid, wanted: w.wanted, free: w.free, short: w.wanted - w.free });
  }
  return short;
}

/** Hire numbers run per year, starting part-way up: R-26-437, R-26-438… (6 Dec 2026; before that
 *  H-2026-437, which keep their numbers). A crew-only quote is CR-26-… (8 Dec 2026), its run shared
 *  with crew bookings (lib/crewNumbers). See numberStart. */
const hirePrefix = (kind?: string | null) => (kind === "crew" ? "CR" : "R");
export function nextHireNumber(year: number, existing: string[], kind?: string | null) {
  return nextRef(hirePrefix(kind), year, 3, existing);
}
/** What every new hire number that year starts with, to find the ones already used. */
export const hireNumberPrefix = (year: number, kind?: string | null) => refPrefix(hirePrefix(kind), year);

/** Group products by category: the usual order first, then the team's own, then Other. */
export function groupByCategory<T extends { category: string | null; name: string }>(items: T[]) {
  const groups = new Map<string, T[]>();
  for (const i of items) {
    const k = i.category || NO_CATEGORY;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(i);
  }
  const order = (k: string) => { const i = (RENTAL_CATEGORIES as readonly string[]).indexOf(k); return k === NO_CATEGORY ? 1e6 : i < 0 ? 1e3 : i; };
  return [...groups.entries()].sort((a, b) => order(a[0]) - order(b[0]) || a[0].localeCompare(b[0]))
    .map(([category, list]) => ({ category, items: list.sort((a, b) => a.name.localeCompare(b.name)) }));
}

// ── Pricing (stage 2) ─────────────────────────────────────────────────────────────────────────
const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * What one unit costs for a number of charged days. With a week rate, each full week costs the
 * week rate, and the days left over cost their day rates but never more than another week.
 */
export function rateFor(days: number, dayRate: number | null, weekRate: number | null) {
  const d = Math.max(0, days);
  const day = dayRate ?? 0;
  if (weekRate == null || weekRate <= 0) return r2(d * day);
  const weeks = Math.floor(d / 7), rest = d - weeks * 7;
  return r2(weeks * weekRate + Math.min(rest * day, weekRate));
}

export type RateBasis = "week" | "day";
export const RATE_BASES: { key: RateBasis; label: string; unit: string; units: string }[] = [
  { key: "week", label: "Week rate", unit: "wk", units: "wks" },
  { key: "day", label: "Day rate", unit: "day", units: "days" },
];
export const isRateBasis = (v: unknown): v is RateBasis => v === "week" || v === "day";
/** Weeks charged for some days on the week rate: whole weeks, rounded up, at least one. */
export const weeksFor = (days: number) => Math.max(1, Math.ceil(Math.max(0, days) / 7 - 1e-9));

export type PricedLine = { quantity: number; dayRate: number | null; weekRate?: number | null; unitPrice?: number | null; discountPct?: number | null; sectionId?: number | null; weightKg?: number | null; rateBasis?: string | null };
/** How a line is charged, for showing it like Flex: "Week rate £24.00 × 1 wk". mixed = older hires (full weeks then days). */
export type LineCharge = { basis: RateBasis | "mixed" | "own"; rate: number | null; units: number };
/**
 * A kit line: its price per unit for the hire and its amount after its discount. Charged on the
 * week rate (rate × weeks) or the day rate (rate × days): the line's own choice, else the hire's
 * (6 Dec 2026). A line with no rate of that kind uses its other rate. Hires from before that have
 * no choice and keep the older rule: full weeks at the week rate, then days. Our own price per
 * unit replaces all of it.
 */
export function linePrice(l: PricedLine, days: number, opts: { basis?: string | null; weeks?: number | null } = {}) {
  const basis = isRateBasis(l.rateBasis) ? l.rateBasis : isRateBasis(opts.basis) ? opts.basis : null;
  const weeks = opts.weeks != null && opts.weeks >= 0 ? opts.weeks : weeksFor(days);
  const dayR = l.dayRate ?? null, weekR = l.weekRate != null && l.weekRate > 0 ? l.weekRate : null;
  let charge: LineCharge;
  if (basis === "week") charge = weekR != null || dayR == null ? { basis: "week", rate: weekR ?? 0, units: weeks } : { basis: "day", rate: dayR, units: Math.max(0, days) };
  else if (basis === "day") charge = dayR != null || weekR == null ? { basis: "day", rate: dayR ?? 0, units: Math.max(0, days) } : { basis: "week", rate: weekR, units: weeks };
  else charge = { basis: "mixed", rate: null, units: Math.max(0, days) };
  const listed = charge.basis === "mixed" ? rateFor(days, dayR, l.weekRate ?? null) : r2((charge.rate ?? 0) * charge.units);
  if (l.unitPrice != null) charge = { ...charge, basis: "own" };
  const each = l.unitPrice != null ? r2(l.unitPrice) : listed;
  const gross = r2(each * l.quantity);
  const off = l.discountPct ? r2((gross * Math.min(100, Math.max(0, l.discountPct))) / 100) : 0;
  return { each, gross, off, amount: r2(gross - off), charge, listed };
}

const num = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));
/** "Week rate £24.00 × 1 wk", "Day rate £5.00 × 3 days", "£31.00 for 9 days", "Our price". */
export function chargeText(c: LineCharge, money: (n: number) => string, days?: number): string {
  if (c.basis === "own") return "Our price";
  if (c.basis === "mixed") return `Weeks + days · ${num(days ?? c.units)} day${(days ?? c.units) === 1 ? "" : "s"}`;
  const b = RATE_BASES.find(x => x.key === c.basis)!;
  return `${b.label} ${money(c.rate ?? 0)} × ${num(c.units)} ${c.units === 1 ? b.unit : b.units}`;
}

const gbp2 = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const plural = (n: number, one: string) => `${num(n)} ${one}${n === 1 ? "" : "s"}`;
/** What a kit line is charged for on the PDF, as Flex shows it: "1 week at £24.00/week", "3 days at £5.00/day". */
export function chargedFor(p: { charge: LineCharge; days: number }) {
  if (p.charge.basis === "week") return `${plural(p.charge.units, "week")} at ${gbp2(p.charge.rate ?? 0)}/week`;
  if (p.charge.basis === "day") return `${plural(p.charge.units, "day")} at ${gbp2(p.charge.rate ?? 0)}/day`;
  return plural(p.days, "day");
}

/** Days charged: as set on the hire, else every day it's away. */
export const chargedDays = (h: { chargeDays?: number | null; outDate: Date | string; returnDate: Date | string }) =>
  h.chargeDays != null && h.chargeDays >= 0 ? h.chargeDays : hireDays(h.outDate, h.returnDate);
/** Weeks charged on the week rate: as set on the hire, else its days charged in whole weeks. */
export const chargedWeeks = (h: { chargeWeeks?: number | null; chargeDays?: number | null; outDate: Date | string; returnDate: Date | string }) =>
  h.chargeWeeks != null && h.chargeWeeks >= 0 ? h.chargeWeeks : weeksFor(chargedDays(h));

// ── Event quotes (3 Dec 2026) ─────────────────────────────────────────────────────────────────
/** A section of an event quote: the hire's dates unless it has its own. */
export type SectionDates = { id: number; name?: string; outDate?: Date | string | null; returnDate?: Date | string | null; chargeDays?: number | null; chargeWeeks?: number | null };
export const hasOwnDates = (s: { outDate?: Date | string | null; returnDate?: Date | string | null }) => !!(s.outDate && s.returnDate);
/** A section's dates: its own, else the hire's. */
export const sectionWindow = (h: { outDate: Date | string; returnDate: Date | string }, s?: SectionDates | null) =>
  s && hasOwnDates(s) ? { outDate: s.outDate!, returnDate: s.returnDate! } : { outDate: h.outDate, returnDate: h.returnDate };
/** Days charged for a section's kit: as set on it, else every day of its own dates, else the hire's days charged. */
export function sectionDays(h: { chargeDays?: number | null; outDate: Date | string; returnDate: Date | string }, s?: SectionDates | null) {
  if (s?.chargeDays != null && s.chargeDays >= 0) return s.chargeDays;
  if (s && hasOwnDates(s)) return hireDays(s.outDate!, s.returnDate!);
  return chargedDays(h);
}
type HireTime = { chargeDays?: number | null; chargeWeeks?: number | null; outDate: Date | string; returnDate: Date | string };
/** Weeks charged for a section's kit: as set on it, else its own days in whole weeks, else the hire's weeks. */
export function sectionWeeks(h: HireTime, s?: SectionDates | null) {
  if (s?.chargeWeeks != null && s.chargeWeeks >= 0) return s.chargeWeeks;
  if (s && ((s.chargeDays != null && s.chargeDays >= 0) || hasOwnDates(s))) return weeksFor(sectionDays(h, s));
  return chargedWeeks(h);
}
/** The hire's lines with the dates their kit is away (their section's, else the hire's). */
export function datedLines<L extends { productId: number; quantity: number; sectionId?: number | null }>(
  h: { outDate: Date | string; returnDate: Date | string; sections?: SectionDates[] | null }, lines: L[],
) {
  const secs = new Map((h.sections ?? []).map(s => [s.id, s]));
  return lines.map(l => ({ ...l, ...sectionWindow(h, l.sectionId != null ? secs.get(l.sectionId) : null) }));
}

type ChargeIn = { quantity: number; unitPrice: number; unitCost?: number | null; sectionId?: number | null };
/**
 * A hire's money: kit (after line discounts, then the hire's discount), other charges, VAT. Each
 * kit line is charged for its section's days. Costs (charges' own costs and sub-hires) give the
 * margin, and `groups` splits it all by section (sections in order, then anything in none).
 */
export function hireTotals(h: {
  chargeDays?: number | null; chargeWeeks?: number | null; rateBasis?: string | null; outDate: Date | string; returnDate: Date | string; discountPct?: number | null; vatRate: number;
  dealPrice?: number | null; // a deal (17 Dec 2026): the price before VAT for the whole hire
  lines: PricedLine[]; charges: ChargeIn[]; sections?: SectionDates[] | null; subHires?: { cost: number | null; sectionId?: number | null }[] | null;
  costs?: { quantity: number; unitCost: number; sectionId?: number | null }[] | null; // travel and stay: what they cost us
}) {
  const days = chargedDays(h);
  const secs = new Map((h.sections ?? []).map(s => [s.id, s]));
  const weeks = chargedWeeks(h);
  const inSec = (l: PricedLine) => l.sectionId != null && secs.has(l.sectionId);
  const lineDays = h.lines.map(l => (inSec(l) ? sectionDays(h, secs.get(l.sectionId!)) : days));
  const lineWeeks = h.lines.map(l => (inSec(l) ? sectionWeeks(h, secs.get(l.sectionId!)) : weeks));
  const priced = h.lines.map((l, i) => ({ ...linePrice(l, lineDays[i], { basis: h.rateBasis, weeks: lineWeeks[i] }), days: lineDays[i], weeks: lineWeeks[i] }));
  const kit = r2(priced.reduce((a, p) => a + p.amount, 0));
  const lineDiscounts = r2(priced.reduce((a, p) => a + p.off, 0));
  const pct = Math.min(100, Math.max(0, h.discountPct ?? 0));
  const hireDiscount = pct ? r2((kit * pct) / 100) : 0;
  const charges = r2(h.charges.reduce((a, c) => a + c.quantity * c.unitPrice, 0));
  // A deal price (17 Dec 2026) replaces the worked-out total; `deal` is the difference (usually less)
  const listNet = r2(kit - hireDiscount + charges);
  const hasDeal = h.dealPrice != null && isFinite(h.dealPrice) && h.dealPrice >= 0;
  const net = hasDeal ? r2(h.dealPrice!) : listNet;
  const deal = r2(net - listNet);
  const vat = r2((net * h.vatRate) / 100);
  // By section: a known section's id, else null (in no section)
  const key = (sid: number | null | undefined) => (sid != null && secs.has(sid) ? sid : null);
  const order: (number | null)[] = [...secs.keys()];
  const g = new Map<number | null, { kit: number; charges: number; cost: number; weightKg: number }>(order.map(k => [k, { kit: 0, charges: 0, cost: 0, weightKg: 0 }]));
  const at = (sid: number | null | undefined) => {
    const k = key(sid);
    if (!g.has(k)) { g.set(k, { kit: 0, charges: 0, cost: 0, weightKg: 0 }); order.push(k); }
    return g.get(k)!;
  };
  h.lines.forEach((l, i) => { const x = at(l.sectionId); x.kit += priced[i].amount; x.weightKg += (l.weightKg ?? 0) * l.quantity; });
  for (const c of h.charges) { const x = at(c.sectionId); x.charges += c.quantity * c.unitPrice; x.cost += c.quantity * (c.unitCost ?? 0); }
  for (const s of h.subHires ?? []) if (s.cost) at(s.sectionId).cost += s.cost;
  for (const c of h.costs ?? []) at(c.sectionId).cost += c.quantity * c.unitCost;
  const groups = order.map(k => {
    const x = g.get(k)!;
    const discount = pct ? r2((x.kit * pct) / 100) : 0; // the hire's discount, shared by each section's kit
    const listG = r2(x.kit - discount + x.charges), cost = r2(x.cost);
    // A deal shares its difference across the sections in proportion to their price
    const gDeal = deal && listNet > 0 ? r2((deal * listG) / listNet) : 0;
    const gNet = r2(listG + gDeal);
    return { sectionId: k, name: k == null ? null : secs.get(k)?.name ?? null, kit: r2(x.kit), discount, charges: r2(x.charges), deal: gDeal, net: gNet, cost,
      margin: r2(gNet - cost), marginPct: gNet > 0 ? Math.round(((gNet - cost) / gNet) * 1000) / 10 : null, weightKg: Math.round(x.weightKg * 10) / 10 };
  });
  const cost = r2(groups.reduce((a, x) => a + x.cost, 0));
  return { days, weeks, priced, kit, lineDiscounts, hireDiscount, charges, listNet, deal, hasDeal, net, vat, gross: r2(net + vat), cost, margin: r2(net - cost),
    marginPct: net > 0 ? Math.round(((net - cost) / net) * 1000) / 10 : null, groups };
}

/** When the invoice is due, from the payment terms: "30 days" → 30 days after issue; "In advance" → the day it goes out; none → on receipt. */
/** A crew job's fees are invoiced before the job (12 Dec 2026): as set on the job, otherwise by the
 *  client's credit terms. A client that isn't one of ours yet pays first. Kit hires: never. */
export const feesFirstOf = (h: { kind?: string | null; feesFirst?: boolean | null; client?: { creditTerms: string } | null }) =>
  h.kind === "crew" && (h.feesFirst ?? (h.client ? h.client.creditTerms !== "account" : true));

export function invoiceDue(terms: string | null | undefined, issued: Date, outDate: Date) {
  const t = (terms ?? "").toLowerCase();
  const m = /(\d{1,3})\s*days?/.exec(t);
  if (m) return new Date(issued.getTime() + Number(m[1]) * DAY);
  if (/advance|on order|before/.test(t)) return outDate < issued ? issued : outDate;
  return issued; // no terms: due on receipt (12 Dec 2026)
}

// ── Warehouse (stage 3) ───────────────────────────────────────────────────────────────────────
export const SUBHIRE_STATUS = { needed: "Needed", ordered: "Ordered", received: "Received", returned: "Sent back" } as const;
export const CONDITION = { ok: "Back OK", damaged: "Damaged", missing: "Missing" } as const;

/**
 * Prep progress for a hire: for each product, how many it wants, how many are covered by
 * sub-hires, how many of our units are scanned out, and how many are still to scan.
 * Units of products that aren't on the hire (cases, or things packed in them) are "extra".
 */
export function prepProgress(
  lines: { productId: number; quantity: number }[],
  subHires: { productId: number | null; quantity: number }[],
  scanned: { productId: number; back: boolean }[],
) {
  const want = new Map<number, number>(), sub = new Map<number, number>(), out = new Map<number, number>(), back = new Map<number, number>();
  for (const l of lines) want.set(l.productId, (want.get(l.productId) ?? 0) + l.quantity);
  for (const s of subHires) if (s.productId != null) sub.set(s.productId, (sub.get(s.productId) ?? 0) + s.quantity);
  for (const u of scanned) { out.set(u.productId, (out.get(u.productId) ?? 0) + 1); if (u.back) back.set(u.productId, (back.get(u.productId) ?? 0) + 1); }
  const rows = [...want].map(([productId, wanted]) => {
    const fromUs = Math.max(0, wanted - (sub.get(productId) ?? 0));
    const sc = out.get(productId) ?? 0;
    return { productId, wanted, subHired: Math.min(wanted, sub.get(productId) ?? 0), fromUs, scanned: sc, toScan: Math.max(0, fromUs - sc), back: back.get(productId) ?? 0 };
  });
  const extra = [...out].filter(([pid]) => !want.has(pid)).map(([productId, n]) => ({ productId, scanned: n, back: back.get(productId) ?? 0 }));
  const toScan = rows.reduce((a, r) => a + r.toScan, 0);
  const outNow = scanned.filter(u => !u.back).length;
  return { rows, extra, toScan, ready: toScan === 0, outNow, allBack: scanned.length > 0 && outNow === 0 };
}

/** A hire's lines less what's sub-hired for it: what our own kit has to cover (each line keeps its dates). */
export function ourShare<L extends { productId: number; quantity: number }>(lines: L[], subHires: { productId: number | null; quantity: number }[]) {
  const sub = new Map<number, number>();
  for (const s of subHires) if (s.productId != null) sub.set(s.productId, (sub.get(s.productId) ?? 0) + s.quantity);
  return lines.map(l => {
    const take = Math.min(l.quantity, sub.get(l.productId) ?? 0);
    sub.set(l.productId, (sub.get(l.productId) ?? 0) - take);
    return { ...l, quantity: l.quantity - take };
  }).filter(l => l.quantity > 0);
}
