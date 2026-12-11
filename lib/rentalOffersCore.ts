// Rentals website stage 4 (build plan 11 Dec 2026): weekly offers, the rules (no database here, so
// they can be tested on their own).
//
// - An offer is quiet kit at a % off for hires within its dates: the kit goes out on or after its
//   first day and comes back by its last. Offers the office hasn't approved count for nothing, and an
//   offer is over by itself once its last day has gone.
// - Quiet kit (the Thursday fill): over the offer's days (4 weeks from the Friday), a day is quiet
//   when at most a quarter of the item's units are booked or pencilled. Free on every day of the 4
//   weeks (nothing booked) = very quiet; quiet on 3 days in 4 or more = quiet. The suggested % off
//   for each is a setting (25% and 40% to start: the plan's "up to 40% off").

export const MAX_OFFER_PCT = 90;
export const OFFER_DAYS = 28; // the Thursday fill offers the next 4 weeks, Friday to Thursday
export const DEFAULT_SETTINGS = { quietPct: 25, veryQuietPct: 40, autoFill: true };
export type OfferSettings = typeof DEFAULT_SETTINGS;

const DAY = 86_400_000;
const ymd = (d: Date | string) => (typeof d === "string" ? d.slice(0, 10) : d.toISOString().slice(0, 10));
export const addDaysYmd = (s: string, n: number) => { const t = new Date(`${s}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
/** Today's date in the UK, as YYYY-MM-DD. */
export const ukToday = (now = new Date()) => now.toLocaleDateString("en-CA", { timeZone: "Europe/London" });
/** Day of the week in the UK: 0 = Monday … 6 = Sunday. */
export const ukWeekdayOf = (now = new Date()) => (new Date(`${ukToday(now)}T12:00:00Z`).getUTCDay() + 6) % 7;

/** The next Friday after today (on a Thursday: tomorrow; on a Friday: a week on). */
export function nextFriday(now = new Date()) {
  const today = ukToday(now), wd = ukWeekdayOf(now);
  return addDaysYmd(today, ((4 - wd + 7) % 7) || 7);
}
/** A new offer's dates: the next Friday, for 4 weeks. */
export const defaultOfferDates = (now = new Date()) => { const from = nextFriday(now); return { from, to: addDaysYmd(from, OFFER_DAYS - 1) }; };

/** A % off as typed: a number above 0 and up to 90 (rounded to a whole %), else null. */
export function readPct(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 && n <= MAX_OFFER_PCT ? n : null;
}

/** How quiet an item is over some days: { quietDays, emptyDays, days }. */
export function quietness(owned: number, byDay: { held: number; pencilled: number }[]) {
  let quietDays = 0, emptyDays = 0;
  for (const d of byDay) {
    const booked = d.held + d.pencilled;
    if (booked === 0) emptyDays++;
    if (owned > 0 && booked <= Math.floor(owned / 4)) quietDays++;
  }
  return { quietDays, emptyDays, days: byDay.length };
}

/** The suggested % off for an item (null: it isn't quiet enough to offer). */
export function suggestPct(q: { quietDays: number; emptyDays: number; days: number }, owned: number, s: OfferSettings = DEFAULT_SETTINGS) {
  if (owned <= 0 || !q.days) return null;
  if (q.emptyDays === q.days) return s.veryQuietPct;
  if (q.quietDays * 4 >= q.days * 3) return s.quietPct;
  return null;
}

export type OfferForPricing = { status: string; startsOn: Date | string; endsOn: Date | string; allPct: number | null; items: { productId: number; pct: number | null }[] };

/** An item's % off on one offer (null: not on it, or no % set). */
export const itemPct = (o: OfferForPricing, productId: number) => {
  const it = o.items.find(i => i.productId === productId);
  return it ? (it.pct ?? o.allPct ?? null) : null;
};

/** Is the offer still showing (approved, and its last day not gone)? */
export const offerLive = (o: { status: string; endsOn: Date | string }, today: string) => o.status === "approved" && ymd(o.endsOn) >= today;

/**
 * The best % off for an item on a hire going out → back (null: none). Approved offers only, and the
 * hire must sit within the offer's dates. A hire that's already ended… can't be booked anyway.
 */
export function offerPctFor(offers: OfferForPricing[], productId: number, out: Date | string, back: Date | string): number | null {
  const a = ymd(out), b = ymd(back);
  let best: number | null = null;
  for (const o of offers) {
    if (o.status !== "approved" || a < ymd(o.startsOn) || b > ymd(o.endsOn)) continue;
    const p = itemPct(o, productId);
    if (p != null && (best == null || p > best)) best = p;
  }
  return best;
}

/** The item's offer to show on the website (the best live one), or null. */
export function showingOffer(offers: OfferForPricing[], productId: number, today: string) {
  let best: { pct: number; from: string; to: string } | null = null;
  for (const o of offers) {
    if (!offerLive(o, today)) continue;
    const p = itemPct(o, productId);
    if (p != null && (!best || p > best.pct)) best = { pct: p, from: ymd(o.startsOn) < today ? today : ymd(o.startsOn), to: ymd(o.endsOn) };
  }
  return best;
}

/** A price with % off, to the penny. */
export const offerPrice = (price: number, pct: number | null) => (pct ? Math.round(price * (100 - pct)) / 100 : price);

/** Check an offer's dates (YYYY-MM-DD): the error, or null. */
export function checkOfferDates(from: unknown, to: unknown, today: string): string | null {
  const ok = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
  if (!ok(from) || !ok(to)) return "Give the offer's first and last days";
  if (to < from) return "The last day is before the first";
  if (to < today) return "Those dates have gone";
  if ((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY > 92) return "An offer can run up to 3 months";
  return null;
}
