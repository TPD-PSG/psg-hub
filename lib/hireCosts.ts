// Travel and stay on a hire (Rentals & Crew, 5 Dec 2026): hotels, travel, mileage, per diems and other
// expenses for the crew going out with the kit. Each is what it costs us (in the hire's margin, and
// flagged to Finance to pay); one the client is charged for gets a charge line that follows it.
// The rules here are shared by the server, the pages and the tests; no server imports.
import { parseRun, runStays, nightsToBook } from "./crewRun.ts";

export const COST_KIND = { hotel: "Hotel", travel: "Travel", mileage: "Mileage", per_diem: "Per diem", expense: "Expense" } as const;
export type CostKind = keyof typeof COST_KIND;
/** What each kind's quantity counts, for the form and the description. */
export const COST_UNIT: Record<CostKind, [string, string]> = { hotel: ["night", "nights"], travel: ["ticket", "tickets"], mileage: ["mile", "miles"], per_diem: ["day", "days"], expense: ["item", "items"] };
export const COST_STATUS = { needed: "To book", booked: "Booked" } as const;
/** PSG's mileage rate (as the staffing coster's travel note): 55p a mile. */
export const MILE_RATE = 0.55;

const r2 = (n: number) => Math.round(n * 100) / 100;
const DAY = 86_400_000;
const isDay = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.slice(0, 10)) && !isNaN(Date.parse(`${v.slice(0, 10)}T00:00:00Z`));
const words = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ").slice(0, max) : null);

export const nightsBetween = (checkIn: string, checkOut: string) => Math.round((Date.parse(`${checkOut.slice(0, 10)}T00:00:00Z`) - Date.parse(`${checkIn.slice(0, 10)}T00:00:00Z`)) / DAY);

/** "Hotel: Premier Inn Salford, 2 nights · Ann Smith", "Mileage: 120 miles · Bob Jones" */
export function costDescription(c: { kind: CostKind; what?: string | null; quantity: number; who?: string | null }) {
  const [one, many] = COST_UNIT[c.kind];
  const qty = c.kind === "travel" || c.kind === "expense" ? (c.quantity === 1 ? "" : `${c.quantity} ${many}`) : `${c.quantity} ${c.quantity === 1 ? one : many}`;
  return [`${COST_KIND[c.kind]}${c.what ? `: ${c.what}` : ""}${qty ? `${c.what ? ", " : ": "}${qty}` : ""}`, c.who].filter(Boolean).join(" · ");
}

export type CostIn = {
  kind: CostKind; what: string | null; crewId: number | null; who: string | null; hotelId: number | null; sectionId: number | null;
  date: string | null; endDate: string | null; quantity: number; unitCost: number; unitPrice: number | null;
  supplierName: string | null; reference: string | null; status: keyof typeof COST_STATUS; notes: string | null;
};

/**
 * Check a cost from the form. A hotel needs its check-in and check-out (its nights are worked out);
 * mileage is costed at 55p a mile unless another rate is given. `was` fills in what a change leaves out.
 */
export function costFields(b: Record<string, unknown>, was?: Partial<CostIn>): { data: CostIn } | { error: string } {
  const get = <K extends keyof CostIn>(k: K) => (k in b ? b[k] : was?.[k]);
  const kind = get("kind") ?? "expense";
  if (typeof kind !== "string" || !(kind in COST_KIND)) return { error: "It's a hotel, travel, mileage, a per diem or an expense" };
  const k = kind as CostKind;
  const what = words(get("what"), 160);
  const num = (v: unknown) => (v == null || v === "" ? null : Number(v));
  const id = (v: unknown) => { const n = num(v); return n != null && Number.isInteger(n) && n > 0 ? n : null; };
  const date = get("date") == null || get("date") === "" ? null : String(get("date")).slice(0, 10);
  let endDate = get("endDate") == null || get("endDate") === "" ? null : String(get("endDate")).slice(0, 10);
  if (date && !isDay(date)) return { error: "That date isn't right" };
  if (endDate && !isDay(endDate)) return { error: "The check-out date isn't right" };
  let quantity = num(get("quantity")) ?? 1;
  if (k === "hotel") {
    if (!date || !endDate) return { error: "Give the hotel's check-in and check-out dates" };
    const nights = nightsBetween(date, endDate);
    if (nights < 1) return { error: "Check-out is at least a day after check-in" };
    if (nights > 120) return { error: "A stay can be up to 120 nights; add another for longer" };
    // Rooms: as sent, else as many as it had (its quantity over its nights), else one
    const wasNights = was?.date && was?.endDate ? nightsBetween(was.date, was.endDate) : 0;
    const rooms = num(b.rooms) ?? (wasNights > 0 && was?.quantity ? Math.max(1, Math.round(was.quantity / wasNights)) : 1);
    if (!Number.isInteger(rooms) || rooms < 1 || rooms > 50) return { error: "Rooms are 1 to 50" };
    quantity = nights * rooms;
  } else endDate = null;
  if (!isFinite(quantity) || quantity <= 0 || quantity > 100_000) return { error: `Say how many ${COST_UNIT[k][1]}` };
  let unitCost = num(get("unitCost"));
  if (unitCost == null && k === "mileage") unitCost = MILE_RATE;
  if (unitCost == null || !isFinite(unitCost) || unitCost < 0 || unitCost > 1e6) return { error: `Say what it costs us a ${COST_UNIT[k][0]}` };
  const unitPrice = num(get("unitPrice"));
  if (unitPrice != null && (!isFinite(unitPrice) || unitPrice < 0 || unitPrice > 1e6)) return { error: "What the client is charged is a number of pounds" };
  const status = get("status") ?? "needed";
  if (typeof status !== "string" || !(status in COST_STATUS)) return { error: "It's to book or booked" };
  return { data: {
    kind: k, what, crewId: id(get("crewId")), who: words(get("who"), 120), hotelId: k === "hotel" ? id(get("hotelId")) : null, sectionId: id(get("sectionId")),
    date, endDate, quantity: r2(quantity), unitCost: r2(unitCost), unitPrice: unitPrice == null ? null : r2(unitPrice),
    supplierName: words(get("supplierName"), 160), reference: words(get("reference"), 80), status: status as CostIn["status"], notes: typeof get("notes") === "string" && (get("notes") as string).trim() ? (get("notes") as string).trim().slice(0, 1000) : null,
  } };
}

export const costTotal = (c: { quantity: number; unitCost: number }) => r2(c.quantity * c.unitCost);

/**
 * The rooms the people booked on a hire's crew jobs may need: each run of days in a row is a stay
 * (in on its first day, out on its last), less the nights a hotel on this hire already covers for
 * that person. A single day needs no room.
 */
export function roomsToBook(booked: { crewId: number; name: string; role: string; runDays: string | null }[], hotels: { crewId: number | null; date: string | null; endDate: string | null }[]) {
  const out: { crewId: number; name: string; role: string; checkIn: string; checkOut: string; nights: string[] }[] = [];
  for (const b of booked) {
    const run = parseRun(b.runDays);
    if (!run) continue;
    const theirs = hotels.filter(h => h.crewId === b.crewId && h.date && h.endDate).map(h => ({ checkIn: h.date!, checkOut: h.endDate! }));
    for (const s of runStays(run)) {
      const nights = nightsToBook(s, theirs);
      if (nights.length) out.push({ crewId: b.crewId, name: b.name, role: b.role, checkIn: s.checkIn, checkOut: s.checkOut, nights });
    }
  }
  return out;
}
