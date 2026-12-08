// AI reads the venue files copied from OneDrive and fills the venue's cells (8 Dec 2026, Toby): the newest
// document wins, even over typed values, but only for values a document actually states (a blank never
// clears a cell). Every readable file (PDF, Word, spreadsheets, photos), once per version of the file.
// The rules, with no server imports, so the tests can check them without calling Claude.
import { SECTIONS, type Field, type FieldKind } from "./venueDirectoryCore.ts";

export type Table = "venue" | "dropOff" | "detail";
export type ReadField = { key: string; table: Table; field: string; label: string; kind: FieldKind; hint?: string };

/** The venue's own basics (not in the directory sections), which documents often give. */
const BASICS: Field[] = [
  { key: "address", label: "Front address", kind: "text" },
  { key: "city", label: "Town or city", kind: "text" },
  { key: "postcode", label: "Postcode", kind: "text" },
  { key: "phone", label: "Main phone", kind: "text" },
  { key: "email", label: "Main email", kind: "text" },
  { key: "website", label: "Website", kind: "text" },
  { key: "capacity", label: "Capacity (seats in the main space)", kind: "int" },
];
/** Left for people: other names and the country code aren't things a tech spec settles. */
const SKIP = new Set(["aliases", "country"]);

/** Every cell the reader may fill, keyed "table.field" (e.g. "dropOff.dockHeightMm"). */
export const READ_FIELDS: ReadField[] = [
  ...BASICS.map(f => ({ key: `venue.${f.key}`, table: "venue" as const, field: f.key, label: f.label, kind: f.kind, hint: f.hint })),
  ...SECTIONS.flatMap(s => s.fields.filter(f => !SKIP.has(f.key)).map(f => ({ key: `${s.table}.${f.key}`, table: s.table, field: f.key, label: f.label, kind: f.kind, hint: f.hint }))),
];
export const readField = (key: string) => READ_FIELDS.find(f => f.key === key) ?? null;

/** How the AI should write each kind of value (it answers in text; coerce() turns it into the cell's value). */
export function kindHelp(kind: FieldKind): string {
  if (kind === "mm") return "a length in millimetres, digits only (10.5m → 10500)";
  if (kind === "kg") return "a weight in kilograms, digits only (2 tonnes → 2000)";
  if (kind === "int") return "a whole number";
  if (kind === "bool") return "yes or no";
  if (kind === "date") return "a date, YYYY-MM-DD";
  if (kind === "long") return "text, as the document says it (a few lines at most)";
  if (kind === "text") return "short text";
  return `one of: ${kind.choice.map(([v, l]) => `${v} (${l})`).join(", ")}`;
}

const MAX = { text: 200, long: 4000, mm: 1_000_000, kg: 100_000, int: 10_000 } as const;

function number(s: string): number | null {
  const t = s.replace(/,/g, "").trim();
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}

/**
 * The AI's text answer as the cell's value, or null when it isn't a usable value of that kind (then the
 * cell is left alone). Lengths and weights take a unit if the AI gave one anyway.
 */
export function coerce(kind: FieldKind, raw: unknown): string | number | boolean | Date | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!s || /^(n\/?a|none|null|unknown|not (stated|given|known)|-+)$/i.test(s)) return null;
  if (kind === "text" || kind === "long") return s.length <= MAX[kind] ? s : s.slice(0, MAX[kind]).trimEnd();
  if (kind === "mm") {
    const m = s.toLowerCase().replace(/\s+/g, "").match(/^([\d.,]+)(mm|cm|m|metres?|meters?)?$/);
    const n = m ? number(m[1]) : null;
    if (n === null) return null;
    const mm = Math.round(!m![2] || m![2] === "mm" ? n : m![2] === "cm" ? n * 10 : n * 1000);
    return mm > 0 && mm <= MAX.mm ? mm : null;
  }
  if (kind === "kg") {
    const m = s.toLowerCase().replace(/\s+/g, "").match(/^([\d.,]+)(kg|kgs|t|tonnes?|tons?)?$/);
    const n = m ? number(m[1]) : null;
    if (n === null) return null;
    const kg = Math.round(!m![2] || m![2].startsWith("kg") ? n : n * 1000);
    return kg > 0 && kg <= MAX.kg ? kg : null;
  }
  if (kind === "int") {
    const n = number(s);
    return n !== null && Number.isInteger(n) && n <= MAX.int ? n : null;
  }
  if (kind === "bool") {
    if (/^(yes|y|true)$/i.test(s)) return true;
    if (/^(no|n|false)$/i.test(s)) return false;
    return null;
  }
  if (kind === "date") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(Date.parse(s))) return null;
    const d = new Date(s + "T00:00:00Z");
    return d.getUTCFullYear() >= 1950 && d.getTime() <= Date.now() + 366 * 86400000 ? d : null;
  }
  const hit = kind.choice.find(([v, l]) => v === s || l.toLowerCase() === s.toLowerCase());
  return hit ? hit[0] : null;
}

/** Which document each cell's value came from, and that document's date. */
export type Source = { docId: number; name: string; modified: string };
export type Sources = Record<string, Source>;

export function readSources(raw: string | null | undefined): Sources {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw);
    return v && typeof v === "object" && !Array.isArray(v) ? v as Sources : {};
  } catch { return {}; }
}

const same = (a: unknown, b: unknown) =>
  a instanceof Date || b instanceof Date ? (a instanceof Date && b instanceof Date && a.getTime() === b.getTime()) : a === b;

/**
 * A section saved by hand: cells whose value someone changed no longer came from a document, so their
 * source goes (the faint file mark would otherwise point at the wrong file). Unchanged cells keep theirs.
 */
export function keepSources(sources: Sources, table: Table, before: Record<string, unknown>, after: Record<string, unknown>): Sources {
  const out: Sources = { ...sources };
  for (const field of Object.keys(after)) if (!same(before[field] ?? null, after[field] ?? null)) delete out[`${table}.${field}`];
  return out;
}

export type Doc = { id: number; name: string; modified: Date };
export type Change = { key: string; table: Table; field: string; value: string | number | boolean | Date };

/**
 * What one document changes. A value is used unless the cell already came from a NEWER other document
 * (so reading an old file after a new one never undoes it); a typed value is overwritten (Toby). Values
 * that match what's there aren't changes, but still record this document as the source.
 */
export function plan(doc: Doc, answers: { field: string; value: string }[], current: Record<string, unknown>, sources: Sources): { changes: Change[]; sources: Sources } {
  const next: Sources = { ...sources };
  const changes: Change[] = [];
  const seen = new Set<string>();
  for (const a of answers) {
    const f = readField(a.field);
    if (!f || seen.has(f.key)) continue;
    const value = coerce(f.kind, a.value);
    if (value === null) continue;
    seen.add(f.key);
    const was = sources[f.key];
    if (was && was.docId !== doc.id && Date.parse(was.modified) > doc.modified.getTime()) continue;
    next[f.key] = { docId: doc.id, name: doc.name, modified: doc.modified.toISOString() };
    if (!same(current[f.key], value)) changes.push({ key: f.key, table: f.table, field: f.field, value });
  }
  return { changes, sources: next };
}

/** Contacts: one with the same name (case, spaces and titles aside) is the same person. */
export const contactKey = (name: string) => name.toLowerCase().replace(/\b(mr|mrs|ms|miss|dr)\.?\s+/g, "").replace(/[^a-z]+/g, " ").trim();

/** Files the reader can send, by type and size (Claude's limits: images 5 MB; PDFs kept under 20 MB). */
export function readable(name: string, mime: string): "pdf" | "word" | "sheet" | "text" | "image" | null {
  const n = name.toLowerCase();
  if (mime === "application/pdf" || n.endsWith(".pdf")) return "pdf";
  if (n.endsWith(".docx") || mime.includes("wordprocessingml")) return "word";
  if (n.endsWith(".xlsx") || mime.includes("spreadsheetml")) return "sheet";
  if (/\.(csv|txt)$/.test(n) || mime === "text/csv" || mime === "text/plain") return "text";
  if (["image/jpeg", "image/png", "image/gif", "image/webp"].includes(mime)) return "image";
  return null;
}
export const MAX_READ_BYTES = { pdf: 20 * 1024 * 1024, image: 5 * 1024 * 1024, word: 25 * 1024 * 1024, sheet: 25 * 1024 * 1024, text: 2 * 1024 * 1024 } as const;
/** Text from a sheet or text file is cut to this many characters (about 50,000 tokens). */
export const MAX_TEXT_CHARS = 200_000;

/** "12 cells, 2 contacts" — what one read changed, for the Documents tab. */
export function summary(cells: number, contacts: number, specs: number): string {
  const bits = [cells && `${cells} cell${cells === 1 ? "" : "s"}`, contacts && `${contacts} contact${contacts === 1 ? "" : "s"}`, specs && `${specs} tech spec line${specs === 1 ? "" : "s"}`].filter(Boolean);
  return bits.length ? bits.join(", ") : "Nothing new";
}
