// Packaged (TWS stage rework step 5, 1 Dec 2026). Pure rules, so the tests can load them. Each
// piece gets its packaging (type, quantity, unit), a storage location, its weight and load details
// (loading position, trailer, loading date and time), a label in the TWS layout (A4 or 100×150mm)
// and a photo of it packed. It's complete once the label is printed and the photo is uploaded.
// The to-be-loaded list is every piece in item-number order.

export const PACKAGING = [
  { key: "crate", label: "Crate" },
  { key: "pallet", label: "Pallet" },
  { key: "stillage", label: "Stillage" },
  { key: "flight_case", label: "Flight case" },
  { key: "soft_cover", label: "Soft cover / dust sheet" },
  { key: "wrapped", label: "Wrapped (film or bubble)" },
  { key: "loose", label: "Loose (no packaging)" },
  { key: "other", label: "Other" },
] as const;
export const packagingLabel = (k: string | null | undefined) => PACKAGING.find(p => p.key === k)?.label ?? (k || "Not set");

export const LABEL_SIZES = { a4: "A4 (landscape)", small: "100 × 150 mm" } as const;
export type LabelSize = keyof typeof LABEL_SIZES;
export const labelSize = (s: unknown): LabelSize => (s === "small" ? "small" : "a4");

type Body = Record<string, unknown>;
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/** The packaging details sent from the dialog, checked. Only the fields present are changed. */
export function packageFields(b: Body): { data: Record<string, unknown> } | { error: string } {
  const data: Record<string, unknown> = {};
  if ("packaging" in b) {
    if (b.packaging !== null && b.packaging !== "" && !PACKAGING.some(p => p.key === b.packaging)) return { error: "Pick a type of packaging" };
    data.packaging = b.packaging || null;
  }
  if ("quantity" in b) {
    const q = Number(b.quantity);
    if (!Number.isInteger(q) || q < 1 || q > 999) return { error: "Quantity is a whole number from 1 to 999" };
    data.quantity = q;
  }
  if ("unit" in b) data.unit = text(b.unit, 40);
  if ("weightKg" in b) {
    if (b.weightKg === null || b.weightKg === "") data.weightKg = null;
    else {
      const w = Number(b.weightKg);
      if (!Number.isFinite(w) || w < 0 || w > 100000) return { error: "Weight is in kg, up to 100,000" };
      data.weightKg = Math.round(w * 10) / 10;
    }
  }
  if ("weightNote" in b) data.weightNote = text(b.weightNote, 80);
  if ("loadingPosition" in b) data.loadingPosition = text(b.loadingPosition, 60);
  if ("trailer" in b) data.trailer = text(b.trailer, 40);
  if ("itemNumber" in b) {
    if (b.itemNumber === null || b.itemNumber === "") data.itemNumber = null;
    else {
      const n = Number(b.itemNumber);
      if (!Number.isInteger(n) || n < 1 || n > 9999) return { error: "Item number is a whole number from 1" };
      data.itemNumber = n;
    }
  }
  if ("loadingAt" in b) {
    if (b.loadingAt === null || b.loadingAt === "") data.loadingAt = null;
    else {
      const d = new Date(String(b.loadingAt));
      if (Number.isNaN(d.getTime())) return { error: "Loading date and time isn't a date" };
      data.loadingAt = d;
    }
  }
  return { data };
}

type Pkg = { packaging: string | null; locationId: number | null; labelPrintedAt: Date | string | null; photoId: number | null; completedAt: Date | string | null };

/** Can this piece's packaging be marked complete? Null when it can, or why not. */
export function packageCompleteBlock(p: Pkg | null): string | null {
  if (!p) return "Add its packaging details first";
  if (p.completedAt) return "It's already complete";
  if (!p.packaging) return "Pick the type of packaging";
  if (!p.locationId) return "Say where it's stored";
  if (!p.labelPrintedAt) return "Print its label first";
  if (!p.photoId) return "Upload a photo of it packed";
  return null;
}

/** Can the Packaged stage be marked complete? Every piece packaged. */
export function packagedBlock(pieces: { completedAt: Date | string | null }[], pieceCount: number): string | null {
  if (!pieceCount) return "The build has no pieces yet";
  const left = pieceCount - pieces.filter(p => p.completedAt).length;
  return left > 0 ? `${left} piece${left === 1 ? " isn't" : "s aren't"} packaged yet` : null;
}

/** The next free item number on the load list. */
export const nextItemNumber = (taken: (number | null)[]) => Math.max(0, ...taken.filter((n): n is number => typeof n === "number")) + 1;

/** Weight as it goes on the label: "1,250 KG". */
export const labelWeight = (kg: number | null | undefined) => (kg == null ? "" : `${kg.toLocaleString("en-GB", { maximumFractionDigits: 1 })} KG`);

/** What one label shows. A piece packed as 3 crates gets 3 labels, "1 of 3" and so on. */
export type LabelInfo = { title: string; subtitle: string | null; piece: string; weight: string; weightNote: string | null; loadingPosition: string | null; trailer: string | null; itemNumber: number | null; of: { n: number; total: number } | null };
export function labelsFor(job: { title: string; subtitle: string | null }, p: { label: string; quantity: number; weightKg: number | null; weightNote: string | null; loadingPosition: string | null; trailer: string | null; itemNumber: number | null }): LabelInfo[] {
  const total = Math.max(1, Math.min(p.quantity || 1, 50));
  return Array.from({ length: total }, (_, i) => ({
    title: job.title.toUpperCase(), subtitle: job.subtitle ? job.subtitle.toUpperCase() : null, piece: p.label.toUpperCase(),
    weight: labelWeight(p.weightKg), weightNote: p.weightNote ? `(${p.weightNote.replace(/^\(|\)$/g, "").toUpperCase()})` : null,
    loadingPosition: p.loadingPosition?.toUpperCase() ?? null, trailer: p.trailer?.toUpperCase() ?? null, itemNumber: p.itemNumber,
    of: total > 1 ? { n: i + 1, total } : null,
  }));
}
