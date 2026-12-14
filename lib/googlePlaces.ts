// Find a hotel on Google (8 Dec 2026, Toby): Google Places (New), with the key in GOOGLE_PLACES_API_KEY.
// The search asks only for names and addresses (Google's cheaper fields); the phone and website are
// fetched once, for the one picked. Nothing is sent but what was typed. Hotels and other places to stay
// in the UK first.
import { latLngOf, placeHits, placeToHotel, type PlaceHit, type PlaceHotel } from "@/lib/googlePlacesCore";

const BASE = "https://places.googleapis.com/v1";
const key = () => process.env.GOOGLE_PLACES_API_KEY?.trim() || null;
export const placesConfigured = () => !!key();

async function call(url: string, init: RequestInit, fields: string) {
  const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key()!, "X-Goog-FieldMask": fields }, signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(`Google said ${r.status}`);
  return r.json();
}

export async function searchHotels(q: string): Promise<PlaceHit[]> {
  return searchPlaces(q, "hotel");
}

/** Places on Google (14 Dec 2026): hotels only, or any place (venues: theatres, arenas, halls, fields). */
export async function searchPlaces(q: string, kind: "hotel" | "venue"): Promise<PlaceHit[]> {
  const body = await call(`${BASE}/places:searchText`, { method: "POST", body: JSON.stringify({ textQuery: q, ...(kind === "hotel" ? { includedType: "lodging" } : {}), regionCode: "GB", languageCode: "en-GB", pageSize: 8 }) },
    "places.id,places.displayName,places.formattedAddress");
  return placeHits(body);
}

export async function hotelFromGoogle(placeId: string): Promise<PlaceHotel | null> {
  const body = await call(`${BASE}/places/${encodeURIComponent(placeId)}?languageCode=en-GB&regionCode=GB`, { method: "GET" },
    "id,displayName,formattedAddress,addressComponents,nationalPhoneNumber,internationalPhoneNumber,websiteUri,location");
  return placeToHotel(body);
}

/** Where a place is, from its name and address (14 Dec 2026), for places with no UK postcode. One
 * search, asking only for the position. Null if Google isn't set up or doesn't find it. */
export async function locate(text: string): Promise<{ lat: number; lng: number } | null> {
  if (!key() || text.trim().length < 3) return null;
  const body = await call(`${BASE}/places:searchText`, { method: "POST", body: JSON.stringify({ textQuery: text.slice(0, 200), languageCode: "en-GB", pageSize: 1 }) }, "places.location") as { places?: { location?: { latitude?: number; longitude?: number } }[] };
  return latLngOf(body.places?.[0]?.location);
}
