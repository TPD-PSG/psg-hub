// Distances by UK postcode (14 Dec 2026). Pure, so the test runs it.

const PC = /\b([A-Z]{1,2}[0-9][A-Z0-9]?)\s*([0-9][A-Z]{2})\b/i;

/** "sw1a1aa" → "SW1A 1AA"; null if it isn't a UK postcode. */
export function cleanPostcode(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const m = v.trim().toUpperCase().match(/^([A-Z]{1,2}[0-9][A-Z0-9]?)\s*([0-9][A-Z]{2})$/);
  return m ? `${m[1]} ${m[2]}` : null;
}

/** The postcode in a line of address, if there is one (the last one wins). */
export function postcodeIn(text: string | null | undefined): string | null {
  if (!text) return null;
  const all = [...text.toUpperCase().matchAll(new RegExp(PC.source, "gi"))];
  const m = all[all.length - 1];
  return m ? `${m[1]} ${m[2]}` : null;
}

export type LatLng = { lat: number; lng: number };
/** Straight-line miles between two points. */
export function milesBetween(a: LatLng, b: LatLng): number {
  const R = 3958.8, rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
/** "0.4 miles", "3.2 miles", "27 miles": as the crow flies. */
export const milesLabel = (m: number) => (m < 10 ? `${m.toFixed(1)} miles` : `${Math.round(m)} miles`);

/** Where to put a point on a small square map centred on `c`, `radius` miles to each edge: 0–1 each way. */
export function plot(c: LatLng, p: LatLng, radius: number) {
  const milesPerLat = 69.0, milesPerLng = 69.0 * Math.cos((c.lat * Math.PI) / 180);
  const x = 0.5 + ((p.lng - c.lng) * milesPerLng) / (2 * radius);
  const y = 0.5 - ((p.lat - c.lat) * milesPerLat) / (2 * radius);
  return { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) };
}

export const mapsLink = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;

/** A hotel's ratings from a form (14 Dec 2026): stars 1–5, our rating 1–5, a short note; blank clears. */
export function readHotelRatings(b: Record<string, unknown>): { stars: number | null; teamRating: number | null; teamNote: string | null } | { error: string } {
  const one = (v: unknown, what: string) => {
    if (v === "" || v == null) return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > 5) throw new Error(`${what} must be 1 to 5`);
    return n;
  };
  try {
    return { stars: one(b.stars, "Stars"), teamRating: one(b.teamRating, "Our rating"), teamNote: typeof b.teamNote === "string" && b.teamNote.trim() ? b.teamNote.trim().slice(0, 300) : null };
  } catch (e) { return { error: (e as Error).message }; }
}

/** Map colours (14 Dec 2026): venues purple, hotels blue, and each kind of supplier its own. */
export const VENUE_COLOR = "#7c3aed", HOTEL_COLOR = "#2563eb", BASE_COLOR = "#111827";
export const SUPPLIER_COLORS: Record<string, string> = {
  contractor: "#dc2626", freelancer: "#db2777", equipment: "#ea580c", transport: "#0891b2", catering: "#16a34a",
  marketing: "#c026d3", legal: "#a16207", insurance: "#0d9488", materials: "#ca8a04", venue: "#6366f1", other: "#6b7280",
};
export const supplierColor = (category: string | null | undefined) => SUPPLIER_COLORS[category ?? ""] ?? SUPPLIER_COLORS.other;
