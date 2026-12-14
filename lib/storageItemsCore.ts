// Storage, stage 4 (9 Dec 2026): the rules for client items, their moves in and out, and item
// requests. Browser-safe and pure, so the pages, the routes and the tests share one copy.
import { depositState } from "./storageBookingCore.ts";

export const ITEM_KINDS = { scenery: "Scenery", props: "Props", soft: "Soft goods", costume: "Costume", kit: "Kit", merch: "Merchandise", other: "Other" } as const;
export type ItemKind = keyof typeof ITEM_KINDS;
export const isItemKind = (k: unknown): k is ItemKind => typeof k === "string" && k in ITEM_KINDS;
/** A type typed in by hand (14 Dec 2026): picking Other lets people write their own, e.g. "Rostra" or "Flight cases". */
export const MAX_KIND_TEXT = 40;
export const customKind = (t: unknown): string | null => {
  if (typeof t !== "string") return null;
  const v = t.replace(/\s+/g, " ").trim().slice(0, MAX_KIND_TEXT);
  if (!v) return null;
  const known = (Object.entries(ITEM_KINDS) as [ItemKind, string][]).find(([k, l]) => k === v.toLowerCase() || l.toLowerCase() === v.toLowerCase());
  return known ? known[0] : v;
};

export const CONDITIONS = { good: "Good", marked: "Marked", damaged: "Damaged", unchecked: "Not checked yet" } as const;
export type Condition = keyof typeof CONDITIONS;
export const isCondition = (c: unknown): c is Condition => typeof c === "string" && c in CONDITIONS;
export const CONDITION_TONE: Record<string, { bg: string; fg: string }> = {
  good: { bg: "#123B2C", fg: "#7FE0A8" }, marked: { bg: "#2A2410", fg: "#F2C46B" }, damaged: { bg: "#3B1220", fg: "#F49AA8" }, unchecked: { bg: "#1A2466", fg: "#C9D2F0" },
};

export const MOVE_LABEL: Record<string, string> = { in: "In", out: "Out", back: "Back in" };
export const MAX_ITEM_PHOTOS = 6;
export const MAX_IMPORT_ROWS = 500;

export class ItemInputError extends Error {}

const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const num = (v: unknown) => {
  if (v === "" || v == null) return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[£,\s]/g, ""));
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};

export type ItemIn = {
  name: string; kind: string /* one of ITEM_KINDS, or a type typed in by hand */; quantity: number; lengthMm: number | null; widthMm: number | null; heightMm: number | null;
  weightKg: number | null; clientRef: string | null; value: number | null; condition: Condition; conditionNote: string | null;
  highUnitOk: boolean; position: string | null; notes: string | null;
};

/**
 * Check and tidy an item from a form or an import row. `partial` (a change to an item) only checks
 * the fields that came in.
 */
export function parseItem(b: Record<string, unknown>, partial = false): Partial<ItemIn> {
  const out: Partial<ItemIn> = {};
  const has = (k: string) => !partial || k in b;
  if (has("name")) {
    const name = str(b.name, 160);
    if (!name) throw new ItemInputError("Give the item a name, e.g. Truck 2 wall");
    out.name = name;
  }
  if (has("kind")) {
    if (b.kind != null && typeof b.kind !== "string") throw new ItemInputError("The type must be words");
    out.kind = customKind(b.kind) ?? "other";
  }
  if (has("quantity")) {
    const q = b.quantity == null || b.quantity === "" ? 1 : Number(b.quantity);
    if (!Number.isInteger(q) || q < 1 || q > 100000) throw new ItemInputError("Quantity is a whole number, 1 or more");
    out.quantity = q;
  }
  for (const [k, label] of [["lengthMm", "Length"], ["widthMm", "Width"], ["heightMm", "Height"]] as const) {
    if (!has(k)) continue;
    const n = num(b[k]);
    if (Number.isNaN(n) || (n != null && n > 100000)) throw new ItemInputError(`${label} is in millimetres`);
    out[k] = n == null ? null : Math.round(n);
  }
  if (has("weightKg")) {
    const n = num(b.weightKg);
    if (Number.isNaN(n) || (n != null && n > 100000)) throw new ItemInputError("Weight is in kilos");
    out.weightKg = n;
  }
  if (has("value")) {
    const n = num(b.value);
    if (Number.isNaN(n)) throw new ItemInputError("Value is an amount in pounds");
    out.value = n == null ? null : Math.round(n * 100) / 100;
  }
  if (has("condition")) {
    if (b.condition != null && b.condition !== "" && !isCondition(b.condition)) throw new ItemInputError("Condition is good, marked or damaged");
    out.condition = isCondition(b.condition) ? b.condition : "good";
  }
  if (has("clientRef")) out.clientRef = str(b.clientRef, 80);
  if (has("conditionNote")) out.conditionNote = str(b.conditionNote, 500);
  if (has("position")) out.position = str(b.position, 80);
  if (has("notes")) out.notes = str(b.notes, 1000);
  if (has("highUnitOk")) out.highUnitOk = b.highUnitOk === true || b.highUnitOk === "true" || b.highUnitOk === "yes";
  if (!partial && (out.condition === "marked" || out.condition === "damaged") && !out.conditionNote) throw new ItemInputError("Say what the marks or damage are");
  return out;
}

/** Items can go in once the deposit has cleared (or there isn't one), on a booking that's on. */
export function checkInBlock(b: { status: string; startDate: Date | string; depositWeeks: number; depositClearedAt: Date | string | null; endDate?: Date | string | null; number?: string }) {
  if (!["confirmed", "live", "ending"].includes(b.status)) return b.status === "ended" || b.status === "cancelled" ? "This booking has finished: nothing can go in" : "Confirm the booking first";
  const d = depositState({ ...b, endDate: b.endDate ?? null });
  if (d.needed && !d.cleared) return "Items can't go in until the deposit has cleared. It clears when Finance records the invoice as paid.";
  return null;
}

/** The top box of a double stack only takes items marked OK for a high unit. */
export function highUnitBlock(space: { code: string; stackedOnId: number | null }, highUnitOk: boolean) {
  return space.stackedOnId && !highUnitOk ? `${space.code} is a high unit (the top of a double stack): only items marked OK for a high unit can go in` : null;
}

/** The next item code: SB-0001, SB-0002… (never reused). */
export function nextItemCode(taken: string[]) {
  const top = Math.max(0, ...taken.map(c => /^SB-(\d+)$/.exec(c)?.[1]).filter(Boolean).map(Number));
  return `SB-${String(top + 1).padStart(4, "0")}`;
}

export const sizeText = (i: { lengthMm: number | null; widthMm: number | null; heightMm: number | null; weightKg: number | null }) => {
  const dims = [i.lengthMm, i.widthMm, i.heightMm].filter((n): n is number => n != null);
  const parts = [dims.length ? `${dims.join(" × ")} mm` : null, i.weightKg != null ? `${i.weightKg.toLocaleString("en-GB", { maximumFractionDigits: 1 })} kg` : null].filter(Boolean);
  return parts.join(" · ");
};

// ── Load lists (Excel or CSV) ───────────────────────────────────────────────────────────────────
// One row per item. Headers are matched loosely; anything not recognised is ignored.
const HEADERS: [keyof ItemIn | "size", RegExp][] = [
  ["name", /^(items?|name|description|desc|piece|item name|item description|piece name)$/],
  ["kind", /^(type|kind|category|dept)/],
  ["quantity", /^(qty|quantity|count|pieces|how many)$/],
  ["lengthMm", /^(l|length)( ?\(?mm\)?)?$/],
  ["widthMm", /^(w|width|depth|d)( ?\(?mm\)?)?$/],
  ["heightMm", /^(h|height)( ?\(?mm\)?)?$/],
  ["weightKg", /^(weight|wt|kg)/],
  ["clientRef", /^(ref|client ref|reference|label|piece no\.?|piece number|item no\.?|item number|no\.?|number|code)$/],
  ["value", /^(value|insured|£)/],
  ["position", /^(where|position|location)/],
  ["notes", /^(notes?|comments?)/],
];

// Matched from the start of a word, so "Flight cases" isn't lighting kit (14 Dec 2026)
const KIND_WORDS: [ItemKind, RegExp][] = [["scenery", /\b(scen|set|flat|truck|wall)/], ["props", /\bprop/], ["soft", /\b(soft|cloth|drape|gauze|curtain)/], ["costume", /\b(costume|wardrobe|wig)/], ["kit", /\b(kit|light|sound|av\b|equip|rig)/], ["merch", /\b(merch|programme|souvenir)/]];
export const kindFromText = (t: string | null) => (t ? KIND_WORDS.find(([, re]) => re.test(t.toLowerCase()))?.[0] ?? "other" : "other") as ItemKind;

export type LoadRow = { row: number; item?: Partial<ItemIn>; error?: string };

/** Rows of cells (first row the headers) into items to check in, each with its problem if any. */
export function readLoadList(rows: unknown[][]): { rows: LoadRow[] } | { error: string } {
  const head = rows.findIndex(r => r.some(c => String(c ?? "").trim()));
  if (head < 0) return { error: "That list is empty" };
  const cols = rows[head].map(c => String(c ?? "").trim().toLowerCase());
  const at: Partial<Record<keyof ItemIn | "size", number>> = {};
  cols.forEach((c, i) => { const hit = HEADERS.find(([k, re]) => at[k] == null && re.test(c)); if (hit) at[hit[0]] = i; });
  if (at.name == null) return { error: "The first row needs headings, with one called Item, Name or Description" };
  const out: LoadRow[] = [];
  for (let r = head + 1; r < rows.length; r++) {
    const cells = rows[r];
    const get = (k: keyof ItemIn) => (at[k] == null ? undefined : cells[at[k]!]);
    if (!cells.some(c => String(c ?? "").trim())) continue;
    if (out.length >= MAX_IMPORT_ROWS) return { error: `${MAX_IMPORT_ROWS} rows at most in one list` };
    const kindText = get("kind") == null ? null : String(get("kind")).trim();
    const raw: Record<string, unknown> = {
      name: get("name") == null ? "" : String(get("name")), kind: isItemKind(kindText?.toLowerCase()) ? kindText!.toLowerCase() : kindText && kindFromText(kindText) === "other" ? customKind(kindText) ?? "other" : kindFromText(kindText),
      quantity: get("quantity") === "" || get("quantity") == null ? 1 : Number(get("quantity")), lengthMm: get("lengthMm"), widthMm: get("widthMm"),
      heightMm: get("heightMm"), weightKg: get("weightKg"), clientRef: get("clientRef") == null ? null : String(get("clientRef")),
      value: get("value"), position: get("position") == null ? null : String(get("position")), notes: get("notes") == null ? null : String(get("notes")),
      condition: "unchecked",
    };
    try { out.push({ row: r + 1, item: parseItem(raw) }); } catch (e) { out.push({ row: r + 1, error: e instanceof Error ? e.message : "Couldn't read this row" }); }
  }
  if (!out.length) return { error: "No items under the headings" };
  return { rows: out };
}

/** Read a CSV file into rows of cells (quotes and commas inside quotes handled). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cell = ""; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/** Counts by type, for the container page's filter chips. */
export function kindCounts(items: { kind: string }[]) {
  const c: Record<string, number> = {};
  for (const i of items) c[i.kind] = (c[i.kind] ?? 0) + 1;
  return Object.entries(c).sort((a, z) => z[1] - a[1]).map(([k, n]) => ({ kind: k, label: isItemKind(k) ? ITEM_KINDS[k] : k, n }));
}

/** Where an item can be found, as one line: "C01 · Back left". */
export const whereText = (i: { space: { code: string } | null; position: string | null; status: string }) =>
  i.status === "out" ? "Out" : [i.space?.code, i.position].filter(Boolean).join(" · ") || "Not placed";
