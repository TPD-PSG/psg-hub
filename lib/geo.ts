// Where postcodes are (14 Dec 2026): from the PostcodeGeo table, or looked up on postcodes.io (free,
// no key, UK only; only the postcodes are sent) and kept, on the live server only. Unknown ones are
// asked again after 30 days.
import { prisma } from "@/lib/prisma";
import { cleanPostcode, type LatLng } from "@/lib/geoCore";

/** May the Hub look places up outside (postcodes.io, Google)? Only the live server: not the dev
 * server, and not GitHub's test runs (which run a production build, with CI set). */
export const outsideLookups = () => process.env.NODE_ENV === "production" && !process.env.CI;

export async function whereAre(postcodes: (string | null | undefined)[]): Promise<Map<string, LatLng>> {
  const want = [...new Set(postcodes.map(cleanPostcode).filter((x): x is string => !!x))];
  const out = new Map<string, LatLng>();
  if (!want.length) return out;
  const known = await prisma.postcodeGeo.findMany({ where: { postcode: { in: want } } });
  const stale = Date.now() - 30 * 86400e3;
  for (const k of known) if (k.found && k.lat != null && k.lng != null) out.set(k.postcode, { lat: k.lat, lng: k.lng });
  // Only the live server asks postcodes.io; the dev server and tests use what's already saved
  if (!outsideLookups()) return out;
  const ask = want.filter(p => !known.some(k => k.postcode === p && (k.found || k.updatedAt.getTime() > stale)));
  for (let i = 0; i < ask.length; i += 100) {
    const batch = ask.slice(i, i + 100);
    try {
      const r = await fetch("https://api.postcodes.io/postcodes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ postcodes: batch }), signal: AbortSignal.timeout(8000) });
      if (!r.ok) continue;
      const j = (await r.json()) as { result?: { query: string; result: { latitude: number; longitude: number } | null }[] };
      for (const row of j.result ?? []) {
        const pc = cleanPostcode(row.query);
        if (!pc) continue;
        const ll = row.result ? { lat: row.result.latitude, lng: row.result.longitude } : null;
        await prisma.postcodeGeo.upsert({ where: { postcode: pc }, create: { postcode: pc, lat: ll?.lat ?? null, lng: ll?.lng ?? null, found: !!ll }, update: { lat: ll?.lat ?? null, lng: ll?.lng ?? null, found: !!ll } });
        if (ll) out.set(pc, ll);
      }
    } catch { /* offline or slow: try again next time */ }
  }
  return out;
}
