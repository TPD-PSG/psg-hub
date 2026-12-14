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
    { key: "flyBarLoadKg", label: "Heaviest load on one bar", kind: "kg", inKg: true },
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

// ---------- Part 2 (9 Dec 2026): checking a venue against the needs ----------

/** Within this much of the need counts as tight (Toby's default, 9 Dec 2026). Weights: within 5%. */
export const TIGHT_MM = 100;
export const TIGHT_KG_SHARE = 0.05;

export type Result = "pass" | "tight" | "fail" | "unknown";
export type VenueSizes = {
  detail?: Record<string, unknown> | null;
  dropOff?: Record<string, unknown> | null;
};
export type CheckLine = { key: string; label: string; need: string; have: string | null; result: Result; why: string };
export type VenueCheck = { result: Result | "none"; lines: CheckLine[]; counts: Record<Result, number> };

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const mmText = (mm: number) => `${(mm / 1000).toLocaleString("en-GB", { maximumFractionDigits: 2 })} m`;
const kgText = (kg: number) => (kg >= 1000 ? `${(kg / 1000).toLocaleString("en-GB", { maximumFractionDigits: 2 })} t` : `${kg} kg`);

const kgOnly = (kg: number) => `${kg.toLocaleString("en-GB")} kg`;

/** A venue size that must be at least the need. inKg: bar loads stay in kg, never tonnes. */
function atLeast(kind: "mm" | "kg" | "int", need: number, have: number | null, inKg = false): { result: Result; why: string } {
  const show = kind === "mm" ? mmText : kind === "kg" ? (inKg ? kgOnly : kgText) : (n: number) => String(n);
  if (have == null) return { result: "unknown", why: "Not in the venue's details: check with the venue" };
  if (have < need) return { result: "fail", why: `${show(need - have)} short` };
  const spare = have - need;
  const tight = kind === "mm" ? spare <= TIGHT_MM : kind === "kg" ? spare <= need * TIGHT_KG_SHARE : false;
  return tight ? { result: "tight", why: spare === 0 ? "Exactly enough" : `Only ${show(spare)} to spare` } : { result: "pass", why: `${show(spare)} to spare` };
}

type Rule = { key: string; label: string; kind: "mm" | "kg" | "int"; have: (s: VenueSizes) => number | null; haveText?: string; inKg?: boolean };
const d = (k: string) => (s: VenueSizes) => num(s.detail?.[k]);
const o = (k: string) => (s: VenueSizes) => num(s.dropOff?.[k]);
const RULES: Rule[] = [
  { key: "stageWidthMm", label: "Stage width", kind: "mm", have: d("stageWidthMm") },
  { key: "stageDepthMm", label: "Stage depth", kind: "mm", have: d("stageDepthMm") },
  { key: "prosWidthMm", label: "Proscenium width", kind: "mm", have: d("prosWidthMm") },
  { key: "prosHeightMm", label: "Proscenium height", kind: "mm", have: d("prosHeightMm") },
  // The narrower wing counts; one side unknown is unknown unless the other already fails
  { key: "wingEachSideMm", label: "Wing space each side", kind: "mm", have: s => {
    const l = num(s.detail?.wingLeftMm), r = num(s.detail?.wingRightMm);
    return l != null && r != null ? Math.min(l, r) : null;
  } },
  { key: "gridHeightMm", label: "Grid height", kind: "mm", have: d("gridHeightMm") },
  { key: "flyBars", label: "Fly bars", kind: "int", have: s => s.detail?.flyingSystem === "none" ? 0 : num(s.detail?.flyBars) },
  { key: "flyBarLengthMm", label: "Fly bar length", kind: "mm", have: d("flyBarLengthMm") },
  { key: "flyBarLoadKg", label: "Load on one bar", kind: "kg", have: d("flyBarLimitKg"), inKg: true },
  { key: "pieceWidthMm", label: "Get-in door width", kind: "mm", have: o("doorWidthMm") },
  { key: "pieceHeightMm", label: "Get-in door height", kind: "mm", have: o("doorHeightMm") },
  { key: "truckLengthMm", label: "Truck length allowed", kind: "mm", have: o("lengthLimitMm") },
  { key: "truckHeightMm", label: "Truck height allowed", kind: "mm", have: o("heightLimitMm") },
  { key: "truckWeightKg", label: "Truck weight allowed", kind: "kg", have: o("weightLimitKg") },
];

const ORDER: Result[] = ["fail", "unknown", "tight", "pass"];

/** One venue against a show's needs: a line per need that's set, and the venue's overall result
 *  (the worst line: doesn't fit, then not known, then tight, then fits). "none" = no needs set. */
export function checkVenue(needs: Record<string, unknown> | null | undefined, sizes: VenueSizes): VenueCheck {
  const lines: CheckLine[] = [];
  const show = (r: Rule, v: number) => (r.kind === "mm" ? mmText(v) : r.kind === "kg" ? (r.inKg ? kgOnly(v) : kgText(v)) : String(v));
  for (const r of RULES) {
    const need = num(needs?.[r.key]);
    if (need == null) continue;
    const have = r.have(sizes);
    let { result, why } = atLeast(r.kind, need, have, r.inKg);
    if (r.key === "wingEachSideMm" && have == null) {
      const l = num(sizes.detail?.wingLeftMm), rt = num(sizes.detail?.wingRightMm);
      const known = l ?? rt;
      if (known != null && known < need) { result = "fail"; why = `${l != null ? "Stage left" : "Stage right"} is ${mmText(need - known)} short; the other side isn't known`; }
    }
    if (r.key === "flyBars" && sizes.detail?.flyingSystem === "none") why = "The venue has no flying";
    lines.push({ key: r.key, label: r.label, need: show(r, need), have: have == null ? null : show(r, have), result, why });
  }
  // Trucks: fewer dock bays than trucks means unloading in turn (tight, not a fail)
  const trucks = num(needs?.trucks);
  if (trucks != null && trucks > 0) {
    const bays = num(sizes.dropOff?.bays);
    lines.push(bays == null
      ? { key: "trucks", label: "Dock bays", need: `${trucks} ${trucks === 1 ? "truck" : "trucks"}`, have: null, result: "unknown", why: "Number of bays not in the venue's details" }
      : { key: "trucks", label: "Dock bays", need: `${trucks} ${trucks === 1 ? "truck" : "trucks"}`, have: `${bays} ${bays === 1 ? "bay" : "bays"}`, result: bays >= trucks ? "pass" : "tight", why: bays >= trucks ? "All can unload at once" : "Trucks unload in turn" });
  }
  const counts = { pass: 0, tight: 0, fail: 0, unknown: 0 } as Record<Result, number>;
  for (const l of lines) counts[l.result]++;
  const result = lines.length ? ORDER.find(x => counts[x] > 0)! : "none";
  return { result, lines, counts };
}

export const RESULT_TEXT: Record<Result | "none", string> = {
  pass: "Fits", tight: "Tight", fail: "Doesn't fit", unknown: "Some sizes not known", none: "No needs set",
};

// ---------- Part 3 (9 Dec 2026): known problem venues, and AI reading a show's document ----------

export const NOTE_MAX = 500;
/** A problem note as typed, tidied, or why not. */
export function parseNote(raw: unknown): string {
  if (typeof raw !== "string" || !raw.trim()) throw new NeedsInputError("Say what the problem is");
  const t = raw.trim().replace(/\s+\n/g, "\n");
  if (t.length > NOTE_MAX) throw new NeedsInputError(`Keep it under ${NOTE_MAX} characters`);
  return t;
}

/** What the AI gives back for one need: the value in mm / kg / a count, and the words in the
 *  document it came from (no words, no value: it must never guess). */
export type ReadValue = { field: string; value: number; quote: string };
export type ReadSuggestion = { key: string; label: string; value: number; quote: string };

const LIMITS = { mm: 100_000, kg: 100_000, int: 500 } as const;

/** The AI's answer, kept only where it's a need we know, a sensible whole number, and backed by
 *  words from the document. The first value for a need wins. */
export function cleanRead(values: unknown): ReadSuggestion[] {
  if (!Array.isArray(values)) return [];
  const out: ReadSuggestion[] = [];
  for (const v of values) {
    if (!v || typeof v !== "object") continue;
    const { field, value, quote } = v as Record<string, unknown>;
    const f = NEED_FIELDS.find(x => x.key === field);
    if (!f || out.some(o => o.key === f.key)) continue;
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) continue;
    const n = Math.round(value);
    const kind = f.kind as "mm" | "kg" | "int";
    if (n > LIMITS[kind] || (kind === "int" && !Number.isInteger(value))) continue;
    if (typeof quote !== "string" || quote.trim().length < 2) continue;
    out.push({ key: f.key, label: f.label, value: n, quote: quote.trim().slice(0, 300) });
  }
  return out;
}

/** What each need means, for the AI (sizes in millimetres, weights in kilograms). */
export const READ_FIELD_LIST = NEED_FIELDS.map(f =>
  `- ${f.key}: ${f.label} (${f.kind === "mm" ? "millimetres" : f.kind === "kg" ? "kilograms" : "a count"})`).join("\n");
