// Hotels from Google (8 Dec 2026, Toby): the Google Places reply turned into a Hotels directory entry.
// No server imports, so the tests can check it without calling Google.

export type PlaceHit = { placeId: string; name: string; address: string | null };
export type PlaceHotel = { name: string; address: string | null; city: string | null; postcode: string | null; phone: string | null; website: string | null; googlePlaceId: string; lat?: number | null; lng?: number | null };

type Component = { longText?: string; shortText?: string; types?: string[] };
type Place = {
  id?: string; displayName?: { text?: string }; formattedAddress?: string; addressComponents?: Component[];
  nationalPhoneNumber?: string; internationalPhoneNumber?: string; websiteUri?: string;
  location?: { latitude?: number; longitude?: number }; // where it is (14 Dec 2026), anywhere in the world
};

/** A latitude and longitude, if they're real numbers in range. */
export function latLngOf(v: { latitude?: unknown; longitude?: unknown } | null | undefined): { lat: number; lng: number } | null {
  const lat = Number(v?.latitude), lng = Number(v?.longitude);
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0) ? { lat, lng } : null;
}

const PLACE_ID = /^[A-Za-z0-9_-]{10,300}$/;
export const isPlaceId = (v: unknown): v is string => typeof v === "string" && PLACE_ID.test(v);

/** What someone typed to search: trimmed, 2 to 120 characters. */
export function cleanQuery(v: unknown): string | null {
  const q = typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
  return q.length >= 2 ? q.slice(0, 120) : null;
}

/** The search results: name and one-line address. */
export function placeHits(body: unknown): PlaceHit[] {
  const places = ((body ?? {}) as { places?: Place[] }).places ?? [];
  return places.filter(p => isPlaceId(p.id) && p.displayName?.text).slice(0, 10)
    .map(p => ({ placeId: p.id!, name: p.displayName!.text!.slice(0, 120), address: p.formattedAddress?.slice(0, 400) ?? null }));
}

const part = (cs: Component[], type: string) => cs.find(c => c.types?.includes(type))?.longText?.trim() || null;

/** One place as a hotel: the street lines as the address (town and postcode in their own boxes). */
export function placeToHotel(body: unknown): PlaceHotel | null {
  const p = (body ?? {}) as Place;
  const name = p.displayName?.text?.trim();
  if (!isPlaceId(p.id) || !name) return null;
  const cs = p.addressComponents ?? [];
  const postcode = part(cs, "postal_code")?.toUpperCase() ?? null;
  const city = part(cs, "postal_town") ?? part(cs, "locality") ?? null;
  const street = [part(cs, "subpremise"), [part(cs, "street_number"), part(cs, "route")].filter(Boolean).join(" "), part(cs, "sublocality") ?? part(cs, "neighborhood")].filter(Boolean).join(", ");
  // No street parts: the formatted address, without the country, town and postcode we hold apart
  const fallback = (p.formattedAddress ?? "").split(",").map(s => s.trim()).filter(s => s && s !== "UK" && s !== "United Kingdom" && s !== city && !(postcode && s.toUpperCase().includes(postcode))).join(", ");
  return {
    name: name.slice(0, 120), address: (street || fallback || null)?.slice(0, 400) ?? null, city: city?.slice(0, 80) ?? null,
    postcode: postcode?.slice(0, 12) ?? null, phone: (p.nationalPhoneNumber ?? p.internationalPhoneNumber)?.slice(0, 40) ?? null,
    website: p.websiteUri && /^https?:\/\//.test(p.websiteUri) ? p.websiteUri.slice(0, 300) : null, googlePlaceId: p.id!,
    lat: latLngOf(p.location)?.lat ?? null, lng: latLngOf(p.location)?.lng ?? null,
  };
}
