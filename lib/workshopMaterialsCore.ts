// Workshop materials suppliers (14 Dec 2026): who sells The Workshop Stoke its timber, steel, paint
// and the rest, and how far they are from the workshop. Pure, so the test runs it.
export const WORKSHOP_POSTCODE = "ST4 7AW"; // Unit 2, Cockshute Industrial Estate, Stoke on Trent
export const MATERIAL_TYPES = [
  { key: "timber", label: "Timber" }, { key: "sheet", label: "Sheet (ply, MDF)" }, { key: "steel", label: "Steel and aluminium" },
  { key: "fixings", label: "Fixings and ironmongery" }, { key: "paint", label: "Paint and scenic" }, { key: "fabric", label: "Fabric and drapes" },
  { key: "foam", label: "Foam and polystyrene" }, { key: "plastics", label: "Plastics and acrylic" }, { key: "resin", label: "Resin and fibreglass" },
  { key: "flooring", label: "Flooring and dance floor" }, { key: "electrical", label: "Electrical and LED" }, { key: "consumables", label: "Tools and consumables" },
] as const;
const KEYS = MATERIAL_TYPES.map(m => m.key) as string[];
export const materialLabel = (k: string) => MATERIAL_TYPES.find(m => m.key === k)?.label ?? k;

/** "steel, paint" or ["steel","paint"] → "steel,paint" (known kinds only, in the list's order), or null. */
export function readMaterialTypes(v: unknown): string | null {
  const raw = Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : [];
  const want = new Set(raw.map(x => String(x).trim().toLowerCase()));
  const out = KEYS.filter(k => want.has(k));
  return out.length ? out.join(",") : null;
}
export const materialTypesOf = (s: string | null | undefined) => (s ? s.split(",").filter(k => KEYS.includes(k)) : []);

/** A materials supplier: the Materials category, or anyone with a material ticked. */
export const isMaterialsSupplier = (s: { category: string; materialTypes?: string | null }) => s.category === "materials" || materialTypesOf(s.materialTypes).length > 0;
