// Duplicate check (14 Dec 2026, roadmap quick win): venues, suppliers and contacts that look like the same
// one. Warns only: nothing is merged or deleted. Clients have their own tidy page with merging (13 Dec).
// No database here, so the pages and tests can load it.
import { editDistance } from "./clientMergeCore.ts";

/** A venue name for matching: also drops "Theatre", "Hall", "Centre" and the like, so "The Lyceum" = "Lyceum Theatre". */
export const venueKey = (s: string) => s.toLowerCase().replace(/&/g, "and")
  .replace(/\b(the|theatre|theater|theatres|hall|halls|centre|center|arts|opera|house|playhouse|venue|ltd|limited|plc)\b/g, "").replace(/[^a-z0-9]/g, "");
export const companyKey = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/\b(limited|ltd|plc|llp|uk|the|company|co|group)\b/g, "").replace(/[^a-z0-9]/g, "");
export const postcodeKey = (s?: string | null) => (s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export const phoneKey = (s?: string | null) => { const d = (s ?? "").replace(/\D/g, "").replace(/^44/, "0"); return d.length >= 9 ? d : ""; };
export const emailKeys = (s?: string | null) => (s ?? "").toLowerCase().split(/[,;\s]+/).map(x => x.trim()).filter(x => /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(x));

const near = (x: string, y: string) => x.length >= 6 && y.length >= 6 && editDistance(x, y, 2) <= (Math.min(x.length, y.length) >= 10 ? 2 : 1);

export type VenueLike = { id: number; name: string; city?: string | null; postcode?: string | null; aliases?: string | null };
/** Why two venues look like the same place, or null. Different towns with the same name (two Grand Theatres) don't count. */
export function venueLookAlike(a: VenueLike, b: VenueLike): string | null {
  const town = (v: VenueLike) => (v.city ?? "").toLowerCase().replace(/[^a-z]/g, "");
  const pa = postcodeKey(a.postcode), pb = postcodeKey(b.postcode);
  const sameTown = !town(a) || !town(b) || town(a) === town(b);
  const names = (v: VenueLike) => [v.name, ...(v.aliases ?? "").split("\n")].map(venueKey).filter(k => k.length >= 3);
  const na = names(a), nb = names(b);
  if (pa && pa === pb) return na.some(x => nb.some(y => x === y || near(x, y) || (Math.min(x.length, y.length) >= 5 && (x.includes(y) || y.includes(x))))) ? "same postcode and name" : "same postcode";
  if (!sameTown) return null;
  if (pa && pb && pa.slice(0, -3) !== pb.slice(0, -3)) return null; // different postcode districts
  if (na[0] && na[0] === nb[0]) return "same name";
  if (na.some(x => nb.includes(x))) return "a name matches the other's other names";
  if (na[0] && nb[0] && near(na[0], nb[0])) return "names nearly the same";
  return null;
}

export type SupplierLike = { id: number; name: string; email?: string | null; phone?: string | null };
export function supplierLookAlike(a: SupplierLike, b: SupplierLike): string | null {
  const ka = companyKey(a.name), kb = companyKey(b.name);
  if (ka.length >= 3 && ka === kb) return "same name";
  const ea = emailKeys(a.email), eb = emailKeys(b.email);
  if (ea.some(e => eb.includes(e))) return "same email";
  if (phoneKey(a.phone) && phoneKey(a.phone) === phoneKey(b.phone)) return "same phone";
  if (near(ka, kb)) return "names nearly the same";
  return null;
}

export type ContactLike = { id: number; name: string; email?: string | null; phone?: string | null; where: string };
/** Contacts are people: the same email or phone, or the same name at the same place. */
export function contactLookAlike(a: ContactLike, b: ContactLike): string | null {
  const ea = emailKeys(a.email), eb = emailKeys(b.email);
  if (ea.some(e => eb.includes(e))) return "same email";
  if (phoneKey(a.phone) && phoneKey(a.phone) === phoneKey(b.phone)) return "same phone";
  const n = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
  if (a.where === b.where && n(a.name).length >= 4 && n(a.name) === n(b.name)) return "same name, same place";
  return null;
}

/** Look-alike pairs (smaller id as `a`), newest first so recent slips show at the top, leaving out ones
 *  someone said are different ("a:b" keys). Stops at `max`. */
export function pairsOf<T extends { id: number }>(list: T[], why: (a: T, b: T) => string | null, notSame: Set<string> = new Set(), max = 300) {
  const out: { a: T; b: T; why: string }[] = [];
  const sorted = [...list].sort((p, q) => q.id - p.id);
  for (let i = 0; i < sorted.length && out.length < max; i++) for (let j = i + 1; j < sorted.length && out.length < max; j++) {
    const b = sorted[i], a = sorted[j];
    if (notSame.has(`${a.id}:${b.id}`)) continue;
    const w = why(a, b);
    if (w) out.push({ a, b, why: w });
  }
  return out;
}

/** Ones already there that look like what's being typed in (for the add forms). */
export function venueMatches<T extends VenueLike>(typed: Omit<VenueLike, "id">, list: T[], notId?: number): T[] {
  if (venueKey(typed.name).length < 3) return [];
  return list.filter(v => v.id !== notId && venueLookAlike({ ...typed, id: -1 }, v));
}

export const LOOK_ALIKE_KINDS = ["venues", "suppliers", "contacts"] as const;
export type LookAlikeKind = (typeof LOOK_ALIKE_KINDS)[number];
export const NOT_SAME_KEY = (k: LookAlikeKind) => `lookAlikes.notSame.${k}`;
