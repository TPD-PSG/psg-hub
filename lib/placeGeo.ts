// Where venues, hotels and suppliers are, anywhere in the world (14 Dec 2026). In order: the position
// saved on the record (from a Google pick or an earlier look-up); a UK postcode (postcodes.io, free);
// otherwise, on the live server only, one Google search by name and address, saved on the record.
// A place Google can't find isn't tried again for 30 days. At most 25 Google look-ups per call.
import { prisma } from "@/lib/prisma";
import { outsideLookups, whereAre } from "@/lib/geo";
import { locate, placesConfigured } from "@/lib/googlePlaces";
import { cleanPostcode, postcodeIn, type LatLng } from "@/lib/geoCore";

export type GeoKind = "venue" | "hotel" | "supplier";
export type GeoRow = { kind: GeoKind; id: number; name: string; address: string | null; city?: string | null; postcode?: string | null; country?: string | null; lat: number | null; lng: number | null; geoCheckedAt: Date | null };
export const GEO_SELECT = { lat: true, lng: true, geoCheckedAt: true } as const;
const MAX_LOOKUPS = 25;

export const ukPostcodeOf = (r: Pick<GeoRow, "postcode" | "address">) => cleanPostcode(r.postcode) ?? postcodeIn(r.address);

async function save(r: GeoRow, ll: LatLng | null) {
  const data = { lat: ll?.lat ?? null, lng: ll?.lng ?? null, geoCheckedAt: new Date() };
  const where = { id: r.id };
  if (r.kind === "venue") await prisma.venue.update({ where, data });
  else if (r.kind === "hotel") await prisma.hotel.update({ where, data });
  else await prisma.supplier.update({ where, data });
}

/** Each row's position, keyed `${kind}${id}`; rows that can't be placed are left out. */
export async function placeAll(rows: GeoRow[], extraPostcodes: string[] = []): Promise<{ at: Map<string, LatLng>; postcodes: Map<string, LatLng> }> {
  const at = new Map<string, LatLng>();
  const need = rows.filter(r => r.lat == null || r.lng == null);
  for (const r of rows) if (r.lat != null && r.lng != null) at.set(`${r.kind}${r.id}`, { lat: r.lat, lng: r.lng });
  const postcodes = await whereAre([...extraPostcodes, ...need.map(ukPostcodeOf)]);
  const rest: GeoRow[] = [];
  for (const r of need) {
    const pc = ukPostcodeOf(r); const ll = pc ? postcodes.get(pc) : undefined;
    if (ll) at.set(`${r.kind}${r.id}`, ll); else rest.push(r);
  }
  if (!outsideLookups() || !placesConfigured()) return { at, postcodes }; // no key: nothing marked as tried
  const stale = Date.now() - 30 * 86400e3;
  const ask = rest.filter(r => (r.address || r.city || r.postcode) && (!r.geoCheckedAt || r.geoCheckedAt.getTime() < stale)).slice(0, MAX_LOOKUPS);
  for (const r of ask) {
    try {
      const ll = await locate([r.name, r.address, r.city, r.postcode, r.country].filter(Boolean).join(", "));
      await save(r, ll);
      if (ll) at.set(`${r.kind}${r.id}`, ll);
    } catch { /* Google slow or off: try next time */ }
  }
  return { at, postcodes };
}

/** A Google pick's position for a create or update; on an update without one, a changed address
 * forgets the saved position so it's found again. */
export function geoFields(body: Record<string, unknown>, was?: { address?: string | null; city?: string | null; postcode?: string | null } | null) {
  const lat = Number(body.lat), lng = Number(body.lng);
  if (body.lat != null && body.lng != null && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng, geoCheckedAt: new Date() };
  if (!was) return {};
  const same = (k: "address" | "city" | "postcode") => !(k in body) || ((body[k] as string | null | undefined) ?? "").toString().trim() === (was[k] ?? "").trim();
  return same("address") && same("city") && same("postcode") ? {} : { lat: null, lng: null, geoCheckedAt: null };
}
