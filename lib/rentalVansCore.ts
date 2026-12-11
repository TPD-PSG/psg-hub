// Rentals website stage 6 (11 Dec 2026): vans already going your way. The rules (no database here).
// Night Run sends its booked trips with spare space; the website shows the day, the town and the
// postcode area, with the delivery discount (a setting, 30% to start: Toby). There's no delivery
// price on the website: the office prices delivery, less the discount.
export const VAN_DAYS = 42; // how far ahead the website shows vans
export const MAX_TRIPS = 300;

const ymd = /^\d{4}-\d{2}-\d{2}$/;
const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ").slice(0, max) : null);

/** The postcode area only ("M3 4LZ" → "M3"): never the full postcode on the website. */
export function postcodeArea(v: unknown): string | null {
  const s = typeof v === "string" ? v.toUpperCase().replace(/[^A-Z0-9 ]/g, "").trim() : "";
  const m = /^([A-Z]{1,2}\d[A-Z\d]?)(?:\s*\d[A-Z]{2})?$/.exec(s);
  return m ? m[1] : null;
}

export type VanTripIn = { externalId: string; day: string; town: string; postcode: string | null; fromTown: string | null; note: string | null };

/** What Night Run sends: { trips: [{ id, date, town, postcode?, fromTown?, note? }] }. */
export function parseTrips(b: unknown): { trips: VanTripIn[] } | { error: string } {
  const list = b && typeof b === "object" ? (b as { trips?: unknown }).trips : null;
  if (!Array.isArray(list)) return { error: "Send { trips: [...] }" };
  if (list.length > MAX_TRIPS) return { error: `At most ${MAX_TRIPS} trips at once` };
  const out: VanTripIn[] = [];
  const seen = new Set<string>();
  for (const [i, t] of list.entries()) {
    const o = (t && typeof t === "object" ? t : {}) as Record<string, unknown>;
    const externalId = str(o.id, 100), day = typeof o.date === "string" ? o.date.slice(0, 10) : "", town = str(o.town, 100);
    if (!externalId || !ymd.test(day) || Number.isNaN(Date.parse(`${day}T12:00:00Z`)) || !town) return { error: `Trip ${i + 1} needs an id, a date (YYYY-MM-DD) and a town` };
    if (seen.has(externalId)) continue;
    seen.add(externalId);
    out.push({ externalId, day, town, postcode: postcodeArea(o.postcode), fromTown: str(o.fromTown, 100), note: str(o.note, 200) });
  }
  return { trips: out };
}

/** "Mon 4 Jan: Manchester (M3), 30% off delivery" for the quote's notes. */
export function vanLine(t: { day: string; town: string; postcode: string | null }, pct: number) {
  const d = new Date(`${t.day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  return `${d}: ${t.town}${t.postcode ? ` (${t.postcode})` : ""}, ${pct}% off delivery`;
}

/** A van fits a hire when it gets there on the hire's first day or up to 3 days before. */
export const VAN_EARLY_DAYS = 3;
export function vanFits(vanDay: string, outDay: string) {
  const early = new Date(`${outDay}T12:00:00Z`); early.setUTCDate(early.getUTCDate() - VAN_EARLY_DAYS);
  return vanDay <= outDay && vanDay >= early.toISOString().slice(0, 10);
}

/** Read the delivery discount: 1 to 100. */
export const readVanPct = (v: unknown) => { const n = typeof v === "string" ? Number(v) : v; return typeof n === "number" && Number.isFinite(n) && n >= 1 && n <= 100 ? Math.round(n) : null; };
