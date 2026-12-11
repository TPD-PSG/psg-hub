// The PSG website's Rentals pages (build plan 11 Dec 2026, stage 1): the rules, kept free of the
// database so tests can check them. Prices on the site are guide prices: the office sets the final
// price. A week costs the item's own week rate (Toby, 11 Dec 2026); kit with no week rate is priced
// by the day.
import { rateFor, hireDays } from "./rentals.ts";
import { isWorkingDay } from "./leave.ts";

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
  // Leftover days that would cost more than a week cost the week rate instead
  const capped = rest * dayRate! >= weekRate!;
  if (!weeks) return capped && rest < 7 ? `${plural(rest, "day")} (week rate)` : plural(rest, "day");
  if (!rest) return plural(weeks, "week");
  return capped ? `${plural(weeks, "week")} + ${plural(rest, "day")} (week rate)` : `${plural(weeks, "week")} + ${plural(rest, "day")}`;
}

/** Days of a hire from the website's dates (both days count, as on office hires). */
export const webHireDays = (from: Date | string, to: Date | string) => hireDays(from, to);

/** The most dates the website can ask about at once. */
export const MAX_WEB_DAYS = 92;

/** "Kit added this month": added in the last 31 days. */
export const isNewKit = (createdAt: Date | string, now = new Date()) => now.getTime() - new Date(createdAt).getTime() < 31 * 86_400_000;

// ── Baskets sent from the website (stage 2) ─────────────────────────────────────────────────────
export const WEB_DELIVERY = { collect: "Collect from us", van: "Van already going your way", timed: "Timed delivery" } as const;
export type WebDelivery = keyof typeof WEB_DELIVERY;

export type WebBasket = {
  from: string; to: string; items: { slug: string; quantity: number }[];
  name: string; email: string; phone: string | null; company: string | null; show: string | null; venue: string | null;
  delivery: WebDelivery; deliveryTo: string | null; notes: string | null; offersOptIn: boolean; fromEmail: boolean; emailToken: string | null; vanTripId: number | null;
};

const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().replace(/[\u0000-\u0009\u000b-\u001f]/g, "").slice(0, max) : null);
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(new Date(`${v}T00:00:00Z`).getTime());

/** Check what the website's basket sent. Returns the basket or an error to show (with the field). */
export function parseBasket(b: Record<string, unknown>, today: Date = new Date()): { ok: WebBasket } | { error: string; field?: string } {
  if (!isDay(b.from) || !isDay(b.to)) return { error: "Pick the dates you need the kit", field: "dates" };
  if (b.to < b.from) return { error: "The return date is before the start", field: "dates" };
  if (b.from < today.toISOString().slice(0, 10)) return { error: "Pick dates from today on", field: "dates" };
  if (webHireDays(b.from, b.to) > 365) return { error: "For hires over a year, please email us", field: "dates" };
  const raw = Array.isArray(b.items) ? b.items : [];
  if (raw.length > 100) return { error: "Up to 100 different items in one basket", field: "items" };
  const seen = new Map<string, number>();
  for (const i of raw) {
    const slug = str((i as Record<string, unknown>)?.slug, 100), q = Number((i as Record<string, unknown>)?.quantity);
    if (!slug || !Number.isInteger(q) || q < 1 || q > 1000) return { error: "Something in the basket didn't come through: check the quantities", field: "items" };
    seen.set(slug, (seen.get(slug) ?? 0) + q);
  }
  const notes = str(b.notes, 2000);
  if (!seen.size && !notes) return { error: "Add some kit, or tell us what you need", field: "items" };
  const name = str(b.name, 120);
  if (!name) return { error: "Give your name", field: "name" };
  const email = str(b.email, 200)?.toLowerCase() ?? null;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Give an email address we can send the price to", field: "email" };
  const delivery = (typeof b.delivery === "string" && b.delivery in WEB_DELIVERY ? b.delivery : "collect") as WebDelivery;
  const deliveryTo = delivery === "collect" ? null : str(b.deliveryTo, 500);
  if (delivery !== "collect" && !deliveryTo) return { error: "Where should we deliver to?", field: "deliveryTo" };
  // Stage 6: the van already going their way they picked
  const vanTripId = delivery === "van" ? Number(b.vanTripId) : null;
  if (delivery === "van" && !(Number.isInteger(vanTripId) && vanTripId! > 0)) return { error: "Pick the van going your way, or choose another delivery", field: "vanTripId" };
  return { ok: {
    from: b.from, to: b.to, items: [...seen].map(([slug, quantity]) => ({ slug, quantity })),
    name, email, phone: str(b.phone, 40), company: str(b.company, 160), show: str(b.show, 160), venue: str(b.venue, 160),
    delivery, deliveryTo, notes, offersOptIn: b.offersOptIn === true || b.offersOptIn === "true", fromEmail: b.source === "friday_email", emailToken: b.source === "friday_email" && typeof b.emailToken === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(b.emailToken) ? b.emailToken : null,
    vanTripId,
  } };
}

/** The quote's title: the show (and venue), else who it's for. */
export const basketTitle = (k: Pick<WebBasket, "show" | "venue" | "company" | "name">) =>
  (k.show ? [k.show, k.venue].filter(Boolean).join(" · ") : `Website request: ${k.company ?? k.name}`).slice(0, 160);

// ── Website quotes in the Hub (stage 3) ─────────────────────────────────────────────────────────

export const SOURCE_LABEL: Record<string, string> = { website: "From the website", friday_email: "Friday offers" };

/**
 * When a website request should have had its final price: one working day after it came in (the same
 * time on the next working day; weekends and bank holidays skipped).
 */
export function pricingDue(requestedAt: Date | string) {
  const t = new Date(requestedAt);
  const d = new Date(t);
  do d.setUTCDate(d.getUTCDate() + 1); while (!isWorkingDay(d.toISOString().slice(0, 10)));
  return d;
}

/** A website request the office hasn't sent a final price for yet. */
export const needsPricing = (h: { source?: string | null; status: string; quoteSentAt?: Date | string | null }) => !!h.source && h.status === "quote" && !h.quoteSentAt;
/** …and it's past its one working day. */
export const pricingOverdue = (h: { source?: string | null; status: string; quoteSentAt?: Date | string | null; requestedAt?: Date | string | null }, now = new Date()) =>
  needsPricing(h) && !!h.requestedAt && pricingDue(h.requestedAt) < now;
