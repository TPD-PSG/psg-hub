// Packaged (TWS stage rework step 5, 1 Dec 2026; packaging lines 2 Dec). Pure rules, so the tests
// can load them. A piece shows on the Packaged stage once it's complete at every earlier stage.
// It gets its packaging as lines (material, quantity, unit: e.g. plastic wrap, 10 metres; edge
// protectors, 8 each), a storage location, its weight and load details (loading position, trailer,
// loading date and time), a label in the TWS layout (A4 or 100×150mm) and a photo of it packed.
// It's complete once the label is printed and the photo is uploaded, and then goes on the
// to-be-loaded list, in item-number order.

/** The packaging materials to pick from. */
export const PACKAGING = [
  { key: "plastic_wrap", label: "Plastic wrap" },
  { key: "edge_protectors", label: "Edge protectors" },
  { key: "truck_blankets", label: "Truck blankets" },
  { key: "bubble_wrap", label: "Bubble wrap" },
  { key: "foam", label: "Foam" },
  { key: "strapping", label: "Strapping" },
  { key: "crate", label: "Crate" },
  { key: "pallet", label: "Pallet" },
  { key: "flight_case", label: "Flight case" },
  { key: "other", label: "Other" },
] as const;
export const packagingLabel = (k: string | null | undefined) => PACKAGING.find(p => p.key === k)?.label ?? (k || "Not set");
export const UNITS = [{ key: "each", label: "Each" }, { key: "metres", label: "Metres" }, { key: "rolls", label: "Rolls" }] as const;

export type PackagingLineIn = { material: string; quantity: number; unit: string };
/** The packaging lines from the dialog, checked (up to 20; a blank line is skipped). */
export function packagingLines(raw: unknown): { lines: PackagingLineIn[] } | { error: string } {
  if (!Array.isArray(raw)) return { error: "Packaging lines are a list" };
  const lines: PackagingLineIn[] = [];
  for (const r of raw.slice(0, 20)) {
    const x = (r ?? {}) as Record<string, unknown>;
    if (!x.material) continue;
    if (!PACKAGING.some(p => p.key === x.material)) return { error: "Pick the packaging from the list" };
    const q = Number(x.quantity);
    if (!Number.isFinite(q) || q <= 0 || q > 10000) return { error: "Each packaging line needs a quantity" };
    const unit = UNITS.some(u => u.key === x.unit) ? String(x.unit) : null;
    if (!unit) return { error: "Pick each, metres or rolls" };
    lines.push({ material: String(x.material), quantity: Math.round(q * 100) / 100, unit });
  }
  return { lines };
}
/** "Plastic wrap 10 metres", "Edge protectors × 8". */
export const lineText = (l: { material: string; quantity: number; unit: string }) => l.unit === "each" ? `${packagingLabel(l.material)} × ${l.quantity}` : `${packagingLabel(l.material)} ${l.quantity} ${l.unit === "rolls" && l.quantity === 1 ? "roll" : l.unit === "metres" && l.quantity === 1 ? "metre" : l.unit}`;

export const LABEL_SIZES = { a4: "A4 (landscape)", small: "100 × 150 mm" } as const;
export type LabelSize = keyof typeof LABEL_SIZES;
export const labelSize = (s: unknown): LabelSize => (s === "small" ? "small" : "a4");

type Body = Record<string, unknown>;
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/** The packaging details sent from the dialog, checked. Only the fields present are changed. */
export function packageFields(b: Body): { data: Record<string, unknown> } | { error: string } {
  const data: Record<string, unknown> = {};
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

type Pkg = { lines: number; locationId: number | null; labelPrintedAt: Date | string | null; photoId: number | null; completedAt: Date | string | null };

/** Can this piece's packaging be marked complete? Null when it can, or why not. */
export function packageCompleteBlock(p: Pkg | null): string | null {
  if (!p) return "Add its packaging details first";
  if (p.completedAt) return "It's already complete";
  if (!p.lines) return "Add what it's packed in";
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

/** What a piece's label shows (one label per piece). */
export type LabelInfo = { title: string; subtitle: string | null; piece: string; weight: string; weightNote: string | null; loadingPosition: string | null; trailer: string | null; itemNumber: number | null };
export function labelFor(job: { title: string; subtitle: string | null }, p: { label: string; weightKg: number | null; weightNote: string | null; loadingPosition: string | null; trailer: string | null; itemNumber: number | null }): LabelInfo {
  return {
    title: job.title.toUpperCase(), subtitle: job.subtitle ? job.subtitle.toUpperCase() : null, piece: p.label.toUpperCase(),
    weight: labelWeight(p.weightKg), weightNote: p.weightNote ? `(${p.weightNote.replace(/^\(|\)$/g, "").toUpperCase()})` : null,
    loadingPosition: p.loadingPosition?.toUpperCase() ?? null, trailer: p.trailer?.toUpperCase() ?? null, itemNumber: p.itemNumber,
  };
}
