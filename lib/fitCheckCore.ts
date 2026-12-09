// Venue fit check (9 Dec 2026). Part 1: what a show needs from a venue (its "tour needs"), kept on
// the production in mm / kg like the venue sizes. Later parts check each tour venue against them.
import { parseFields, type Field } from "./venueDirectoryCore.ts";

export type NeedGroup = { title: string; hint?: string; fields: Field[] };

export const NEED_GROUPS: NeedGroup[] = [
  { title: "Stage", fields: [
    { key: "stageWidthMm", label: "Stage width at least", kind: "mm" },
    { key: "stageDepthMm", label: "Stage depth at least", kind: "mm" },
    { key: "prosWidthMm", label: "Proscenium width at least", kind: "mm" },
    { key: "prosHeightMm", label: "Proscenium height at least", kind: "mm" },
    { key: "wingEachSideMm", label: "Wing space each side", kind: "mm" },
  ] },
  { title: "Flying", fields: [
    { key: "gridHeightMm", label: "Grid height at least", kind: "mm" },
    { key: "flyBars", label: "Fly bars needed", kind: "int" },
    { key: "flyBarLengthMm", label: "Fly bar length at least", kind: "mm" },
    { key: "flyBarLoadKg", label: "Heaviest load on one bar", kind: "kg" },
  ] },
  { title: "Get-in", hint: "The biggest piece of set that has to go through the get-in door.", fields: [
    { key: "pieceWidthMm", label: "Biggest piece: width", kind: "mm" },
    { key: "pieceHeightMm", label: "Biggest piece: height", kind: "mm" },
  ] },
  { title: "Trucks", fields: [
    { key: "trucks", label: "Number of trucks", kind: "int" },
    { key: "truckLengthMm", label: "Truck length", kind: "mm" },
    { key: "truckHeightMm", label: "Truck height", kind: "mm" },
    { key: "truckWeightKg", label: "Truck weight (loaded)", kind: "kg" },
  ] },
];

export const NEED_FIELDS: Field[] = NEED_GROUPS.flatMap(g => g.fields);
export const NOTES_MAX = 2000;

export class NeedsInputError extends Error {}

/** The tour needs from a request body: every size (blank = no need), plus notes. Saving replaces them all. */
export function parseNeeds(body: Record<string, unknown>): Record<string, unknown> {
  let out: Record<string, unknown>;
  try { out = parseFields(NEED_FIELDS, body); } catch (e) { throw new NeedsInputError((e as Error).message); }
  const n = body.notes;
  if (n !== undefined && n !== null && typeof n !== "string") throw new NeedsInputError("Notes must be text");
  const t = typeof n === "string" ? n.trim() : "";
  if (t.length > NOTES_MAX) throw new NeedsInputError(`Notes: keep it under ${NOTES_MAX} characters`);
  out.notes = t || null;
  return out;
}

/** How many needs are filled in (the panel shows "3 needs set"). */
export const needsSet = (n: Record<string, unknown> | null | undefined) => n ? NEED_FIELDS.filter(f => n[f.key] != null).length : 0;
