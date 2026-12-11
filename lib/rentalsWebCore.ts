// The PSG website's Rentals pages (build plan 11 Dec 2026, stage 1): the rules, kept free of the
// database so tests can check them. Prices on the site are guide prices: the office sets the final
// price. A week costs the item's own week rate (Toby, 11 Dec 2026); kit with no week rate is priced
// by the day.
import { rateFor, hireDays } from "./rentals.ts";

const r2 = (n: number) => Math.round(n * 100) / 100;

/** "Robe MegaPointe (spot)" → "robe-megapointe-spot" */
export function webSlugOf(name: string) {
  return name.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "item";
}

/** A web address no other item has: the name's, then -2, -3… */
export function uniqueSlug(name: string, taken: Set<string>) {
  const base = webSlugOf(name);
  let s = base;
  for (let n = 2; taken.has(s); n++) s = `${base}-${n}`;
  return s;
}

/** Lines typed into "In the box": one thing per line, blanks and bullets dropped. */
export const boxLines = (v: string | null | undefined) => (v ?? "").split("\n").map(l => l.replace(/^[-•*]\s*/, "").trim()).filter(Boolean).slice(0, 30);

/**
 * The guide price of one unit for a hire's days: the week rate for each full week and the days left
 * over at the day rate (never more than another week), as on office quotes. No week rate: days ×
 * the day rate. No day rate: whole weeks at the week rate. Neither: null (price on request).
 */
export function guidePrice(days: number, dayRate: number | null, weekRate: number | null): number | null {
  const d = Math.max(1, Math.round(days));
  const week = weekRate != null && weekRate > 0 ? weekRate : null, day = dayRate != null && dayRate > 0 ? dayRate : null;
  if (day == null && week == null) return null;
  if (day == null) return r2(Math.ceil(d / 7) * week!);
  return rateFor(d, day, week);
}

/** How the guide price was worked out, for the basket: "1 week" / "2 weeks + 3 days" / "3 days". */
export function guideBasis(days: number, dayRate: number | null, weekRate: number | null) {
  const d = Math.max(1, Math.round(days));
  const week = weekRate != null && weekRate > 0, day = dayRate != null && dayRate > 0;
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  if (!week) return plural(d, "day");
  if (!day) return plural(Math.ceil(d / 7), "week");
  const weeks = Math.floor(d / 7), rest = d - weeks * 7;
  if (!weeks) return rest * dayRate! >= weekRate! ? "1 week" : plural(rest, "day");
  if (!rest) return plural(weeks, "week");
  return rest * dayRate! >= weekRate! ? plural(weeks + 1, "week") : `${plural(weeks, "week")} + ${plural(rest, "day")}`;
}

/** Days of a hire from the website's dates (both days count, as on office hires). */
export const webHireDays = (from: Date | string, to: Date | string) => hireDays(from, to);

/** The most dates the website can ask about at once. */
export const MAX_WEB_DAYS = 92;

/** "Kit added this month": added in the last 31 days. */
export const isNewKit = (createdAt: Date | string, now = new Date()) => now.getTime() - new Date(createdAt).getTime() < 31 * 86_400_000;
