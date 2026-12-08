// Crew booking accommodation, like TeamTrack (8 Dec 2026, Toby): the rules, with no server imports so
// the tests can check them. A booking has hotels; under each, the people staying (someone picked on the
// booking) with check-in, check-out, booking ref and an optional rate a night. Who pays is us or the
// client (the client usually books). Each person sees only their own stay: no rates.

export const PAID_BY = { us: "We pay", client: "Client pays" } as const;
export type PaidBy = keyof typeof PAID_BY;
export const isPaidBy = (v: unknown): v is PaidBy => typeof v === "string" && Object.prototype.hasOwnProperty.call(PAID_BY, v);

const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(`${v}T00:00:00Z`));
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/** Nights between check-in and check-out (YYYY-MM-DD). */
export const nights = (checkIn: string, checkOut: string) => Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86400000);

export type StayIn = { pickId: number; checkIn: string; checkOut: string; bookingRef: string | null; ratePerNight: number | null };

/** One person's stay as typed, or what's wrong with it. */
export function cleanStay(raw: unknown, pickIds: number[]): StayIn | { error: string } {
  const r = (raw ?? {}) as Record<string, unknown>;
  const pickId = Number(r.pickId);
  if (!Number.isInteger(pickId) || !pickIds.includes(pickId)) return { error: "Pick who's staying (someone on this booking)" };
  if (!isDay(r.checkIn) || !isDay(r.checkOut)) return { error: "Give the check-in and check-out dates" };
  const n = nights(r.checkIn, r.checkOut);
  if (n < 1) return { error: "Check-out must be after check-in" };
  if (n > 120) return { error: "A stay can be 120 nights at most" };
  let rate: number | null = null;
  if (r.ratePerNight !== null && r.ratePerNight !== undefined && r.ratePerNight !== "") {
    rate = Number(r.ratePerNight);
    if (!Number.isFinite(rate) || rate < 0 || rate > 10000) return { error: "The rate a night must be £0 to £10,000" };
    rate = Math.round(rate * 100) / 100;
  }
  return { pickId, checkIn: r.checkIn, checkOut: r.checkOut, bookingRef: text(r.bookingRef, 60), ratePerNight: rate };
}

/** A hotel's own details as typed (they're saved to the shared Hotels directory). */
export function cleanHotel(raw: unknown): { name: string; phone: string | null; address: string | null; city: string | null; postcode: string | null; website?: string | null } | { error: string } {
  const r = (raw ?? {}) as Record<string, unknown>;
  const name = text(r.name, 120);
  if (!name) return { error: "Give the hotel's name" };
  const site = text(r.website, 300);
  return { name, phone: text(r.phone, 40), address: text(r.address, 400), city: text(r.city, 80), postcode: text(r.postcode, 12)?.toUpperCase() ?? null,
    ...("website" in r ? { website: site && /^https?:\/\//i.test(site) ? site : null } : {}) };
}

/** What a stay costs (rate a night × nights), or null with no rate. */
export const stayCost = (s: { checkIn: string; checkOut: string; ratePerNight: number | null }) =>
  s.ratePerNight == null ? null : Math.round(s.ratePerNight * nights(s.checkIn, s.checkOut) * 100) / 100;

/** The booking's accommodation total, split by who pays. */
export function accommodationTotals(blocks: { paidBy: string | null; stays: { checkIn: string; checkOut: string; ratePerNight: number | null }[] }[]) {
  const t = { us: 0, client: 0, unsaid: 0, nights: 0 };
  for (const b of blocks) for (const s of b.stays) {
    t.nights += nights(s.checkIn, s.checkOut);
    const c = stayCost(s) ?? 0;
    if (b.paidBy === "us") t.us += c; else if (b.paidBy === "client") t.client += c; else t.unsaid += c;
  }
  return { ...t, us: Math.round(t.us * 100) / 100, client: Math.round(t.client * 100) / 100, unsaid: Math.round(t.unsaid * 100) / 100 };
}

/** What one person sees of their own stay (crew app, their link, their email): no rates or costs. */
export type MyStay = { hotel: string; address: string | null; phone: string | null; checkIn: string; checkOut: string; nights: number; ref: string | null; breakfast: boolean; vanParking: boolean; notes: string | null };

const dayWords = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** One line for a message: "Premier Inn Wimbledon, Sat 14 Nov to Sun 15 Nov (1 night), ref BIU5317393, breakfast". */
export function stayLine(s: MyStay) {
  const bits = [`${s.hotel}, ${dayWords(s.checkIn)} to ${dayWords(s.checkOut)} (${s.nights} night${s.nights === 1 ? "" : "s"})`];
  if (s.ref) bits.push(`ref ${s.ref}`);
  if (s.breakfast) bits.push("breakfast included");
  if (s.vanParking) bits.push("van parking");
  return bits.join(", ");
}
