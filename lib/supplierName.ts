// Supplier names and categories (10 Dec 2026), shared by the register page, the Sage import and the routes.
// No database here, so the page and the tests can load it.

export const SUPPLIER_CATEGORIES = ["venue", "contractor", "freelancer", "equipment", "transport", "catering", "marketing", "legal", "insurance", "materials", "other"] as const;

/** A name for matching: ignores case, "Ltd"/"Limited"/"plc"/"LLP"/"The", "&" against "and", and punctuation. */
export const nameKey = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/\b(ltd|limited|plc|llp|the)\b/g, "").replace(/[^a-z0-9]/g, "");

/** Suppliers already in the register that look like the same one (by that name), leaving out the one being edited. */
export function lookAlikes<T extends { id: number; name: string }>(name: string, list: T[], notId?: number): T[] {
  const k = nameKey(name);
  if (k.length < 3) return [];
  return list.filter(s => s.id !== notId && nameKey(s.name) === k);
}
