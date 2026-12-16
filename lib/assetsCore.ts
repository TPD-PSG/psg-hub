// Assets (build plan, 15 Dec 2026): the rules for the company asset register, kept free of the
// database so tests can check them directly. Company kit that isn't for hire, for PSG and TWS.
// Toby's answers: no minimum value, any staff can add and edit, vehicles listed here and linked to
// Night Run, labels the same size as kit labels, book value for Finance and directors only.

export const ASSET_TYPES = {
  it: "IT",
  machine: "Workshop machine",
  power_tool: "Power tool",
  office: "Office",
  ppe: "PPE",
  vehicle: "Vehicle",
  other: "Other",
} as const;
export type AssetType = keyof typeof ASSET_TYPES;
export const isAssetType = (t: unknown): t is AssetType => typeof t === "string" && t in ASSET_TYPES;

export const ASSET_STATUS = {
  in_use: "In use",
  spare: "Spare",
  repair: "In repair",
  lost: "Lost or stolen",
  disposed: "Disposed",
  moved: "Moved to Kit and stock", // stage 8
} as const;
export type AssetStatus = keyof typeof ASSET_STATUS;
export const isAssetStatus = (s: unknown): s is AssetStatus => typeof s === "string" && s in ASSET_STATUS;
/** Still on the books: everything but disposed. */
export const onRegister = (status: string) => status !== "disposed" && status !== "moved";

export const STATUS_TONE: Record<string, { bg: string; fg: string }> = {
  in_use: { bg: "#1F6B45", fg: "#E6FFF1" },
  spare: { bg: "#22307A", fg: "#C9D2F0" },
  repair: { bg: "#8A5A00", fg: "#FFF3D6" },
  lost: { bg: "#8B1D2C", fg: "#FFE3E7" },
  disposed: { bg: "#3A3F55", fg: "#C9CDD9" },
  moved: { bg: "#3A3F55", fg: "#C9CDD9" },
};

export const FILE_KINDS = { photo: "Photo", receipt: "Receipt", other: "Other paper" } as const;
export type AssetFileKind = keyof typeof FILE_KINDS;
export const MAX_ASSET_FILES = 12;
export const MAX_IMPORT_ROWS = 1000;

export class AssetInputError extends Error {}

/** A-0001, A-0002… the next free number, skipping any already on an asset or a kit label. */
/** Asset numbers start at A-1628 (16 Dec 2026, Toby), then run on after the highest used. */
export const FIRST_ASSET_NUMBER = 1628;
export function nextAssetNumbers(taken: Iterable<string>, count = 1): string[] {
  const used = new Set<string>();
  let max = FIRST_ASSET_NUMBER - 1;
  for (const t of taken) {
    const u = t.toUpperCase();
    used.add(u);
    const m = /^A-(\d+)$/.exec(u);
    if (m) max = Math.max(max, Number(m[1]));
  }
  const out: string[] = [];
  for (let n = max + 1; out.length < count; n++) {
    const c = `A-${String(n).padStart(4, "0")}`;
    if (!used.has(c)) out.push(c);
  }
  return out;
}
/** A number typed by hand (an old tag kept): letters, digits and - . / only, as kit barcodes. */
export const cleanAssetNumber = (s: unknown) => (typeof s === "string" ? s.trim().replace(/\s+/g, "").toUpperCase().slice(0, 40) : "");
export const validAssetNumber = (s: string) => /^[A-Z0-9._\-/]{3,40}$/.test(s);

export type AssetIn = {
  entityId: number; type: AssetType; name: string; make: string | null; model: string | null; serial: string | null;
  supplierId: number | null; supplierName: string | null; boughtAt: Date | null; cost: number | null; warrantyEnd: Date | null;
  sageRef: string | null; replacementValue: number | null; location: string | null; status: AssetStatus; nightRunRef: string | null; notes: string | null;
};

const text = (v: unknown, max = 200) => {
  if (v == null) return null;
  const s = String(v).trim().slice(0, max);
  return s || null;
};
function money(v: unknown, label: string): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[£,\s]/g, ""));
  if (!Number.isFinite(n) || n < 0 || n > 10_000_000) throw new AssetInputError(`${label} must be an amount in pounds`);
  return Math.round(n * 100) / 100;
}
/** A date as typed: 2026-03-14, 14/03/2026, 14/3/26, or a spreadsheet date. */
export function parseDay(v: unknown, label: string): Date | null {
  if (v == null || v === "") return null;
  if (v instanceof Date) { if (Number.isNaN(v.getTime())) throw new AssetInputError(`${label} isn't a date`); return new Date(Date.UTC(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate())); }
  const s = String(v).trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  let y: number, mo: number, d: number;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(s))) { d = +m[1]; mo = +m[2]; y = +m[3]; if (y < 100) y += 2000; }
  else throw new AssetInputError(`${label} isn't a date (use 14/03/2026)`);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCMonth() !== mo - 1 || y < 1950 || y > 2100) throw new AssetInputError(`${label} isn't a date`);
  return dt;
}
const id = (v: unknown) => (v == null || v === "" ? null : Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);

/** An asset from a form or an import row. `partial` (an edit) only reads the fields sent. */
export function parseAsset(b: Record<string, unknown>, partial = false): Partial<AssetIn> {
  const out: Partial<AssetIn> = {};
  const has = (k: string) => !partial || k in b;
  if (has("entityId")) { const e = id(b.entityId); if (!e) throw new AssetInputError("Pick the company that owns it"); out.entityId = e; }
  if (has("type")) { if (!isAssetType(b.type)) throw new AssetInputError("Pick a type"); out.type = b.type; }
  if (has("name")) { const n = text(b.name); if (!n) throw new AssetInputError("Give it a name, such as \"Dell laptop\""); out.name = n; }
  for (const k of ["make", "model", "serial", "supplierName", "sageRef", "location", "nightRunRef"] as const) if (has(k)) out[k] = text(b[k], k === "location" ? 120 : 200);
  if (has("notes")) out.notes = text(b.notes, 2000);
  if (has("supplierId")) out.supplierId = id(b.supplierId);
  if (has("boughtAt")) out.boughtAt = parseDay(b.boughtAt, "The date bought");
  if (has("warrantyEnd")) out.warrantyEnd = parseDay(b.warrantyEnd, "The warranty end");
  if (has("cost")) out.cost = money(b.cost, "The cost");
  if (has("replacementValue")) out.replacementValue = money(b.replacementValue, "The replacement value");
  if (has("status")) { if (b.status == null && !partial) out.status = "in_use"; else if (!isAssetStatus(b.status)) throw new AssetInputError("Pick a status"); else out.status = b.status; }
  if (!partial && !out.status) out.status = "in_use";
  if (out.type && out.type !== "vehicle" && "nightRunRef" in out && !partial) out.nightRunRef = null;
  return out;
}

/** What changed, in words, for the asset's history. */
const LABELS: Record<string, string> = {
  entityId: "company", type: "type", name: "name", make: "make", model: "model", serial: "serial", supplierName: "supplier", supplierId: "supplier",
  boughtAt: "date bought", cost: "cost", warrantyEnd: "warranty end", sageRef: "Sage ref", replacementValue: "replacement value",
  location: "location", status: "status", nightRunRef: "Night Run link", notes: "notes",
};
const same = (a: unknown, b: unknown) => (a instanceof Date || b instanceof Date ? (a ? new Date(a as Date).getTime() : null) === (b ? new Date(b as Date).getTime() : null) : (a ?? null) === (b ?? null));
export function changedFields(before: Record<string, unknown>, next: Partial<AssetIn>): string[] {
  return Object.keys(next).filter(k => k in LABELS && !same(before[k], next[k as keyof AssetIn]));
}
export function changeText(before: Record<string, unknown>, next: Partial<AssetIn>): string | null {
  const keys = changedFields(before, next);
  if (!keys.length) return null;
  if (keys.length === 1 && keys[0] === "location") return `Moved to ${next.location ?? "no set place"}`;
  const parts = keys.map(k => {
    if (k === "status") return `status ${ASSET_STATUS[before.status as AssetStatus] ?? before.status} → ${ASSET_STATUS[next.status as AssetStatus]}`;
    if (k === "location") return `moved to ${next.location ?? "no set place"}`;
    return LABELS[k];
  });
  return `Changed ${[...new Set(parts)].join(", ")}`;
}

// ── Import from a spreadsheet ─────────────────────────────────────────────────────────────────────
/** Column headings an import understands, with the words people use for them. */
export const IMPORT_COLUMNS: { key: string; label: string; words: RegExp }[] = [
  { key: "number", label: "Asset number", words: /^(asset )?(number|no\.?|tag|asset tag|asset id|ref(erence)?|code|barcode)$/ },
  { key: "company", label: "Company", words: /^(company|owner|owned by|entity|business)$/ },
  { key: "type", label: "Type", words: /^(type|category|kind|class)$/ },
  { key: "name", label: "Name", words: /^(name|item|description|asset|what)$/ },
  { key: "make", label: "Make", words: /^(make|manufacturer|brand)$/ },
  { key: "model", label: "Model", words: /^model$/ },
  { key: "serial", label: "Serial", words: /^(serial|serial (no\.?|number)|s\/n|sn)$/ },
  { key: "supplierName", label: "Supplier", words: /^(supplier|bought from|vendor)$/ },
  { key: "boughtAt", label: "Date bought", words: /^(date bought|bought|purchase date|purchased|date purchased|date)$/ },
  { key: "cost", label: "Cost", words: /^(cost|price|purchase (cost|price)|value)$/ },
  { key: "warrantyEnd", label: "Warranty end", words: /^(warranty( end| ends| until| expiry)?)$/ },
  { key: "sageRef", label: "Sage ref", words: /^(sage( ref| fixed asset| asset)?|fixed asset( ref)?)$/ },
  { key: "replacementValue", label: "Replacement value", words: /^(replacement( value| cost)?|insured value|insurance value)$/ },
  { key: "location", label: "Location", words: /^(location|where|site|room|place)$/ },
  { key: "status", label: "Status", words: /^(status|state|condition)$/ },
  { key: "notes", label: "Notes", words: /^(notes?|comments?)$/ },
];

/** Which column holds what, from the heading row. Unknown headings are ignored. */
export function mapHeadings(row: string[]): Record<string, number> {
  const map: Record<string, number> = {};
  row.forEach((h, i) => {
    const w = String(h ?? "").trim().toLowerCase().replace(/[_:]+/g, " ").replace(/\s+/g, " ");
    const c = IMPORT_COLUMNS.find(c => c.words.test(w));
    if (c && !(c.key in map)) map[c.key] = i;
  });
  return map;
}

const TYPE_WORDS: [AssetType, RegExp][] = [
  ["it", /\b(it|laptop|computer|pc|mac|macbook|monitor|screen|phone|iphone|tablet|ipad|printer|router|server|keyboard|dock)s?\b/],
  ["vehicle", /\b(vehicle|van|car|truck|lorry|trailer|forklift|telehandler)s?\b/],
  ["machine", /\b(machine|workshop|lathe|cnc|bandsaw|panel saw|planer|thicknesser|compressor|welder|spray booth|press)s?\b/],
  ["power_tool", /\b(power tool|drill|driver|saw|grinder|sander|router tool|nailer|impact|jigsaw)s?\b/],
  ["ppe", /\b(ppe|harness|helmet|hard hat|boots|gloves|goggles|hi-?vis|lanyard|ear defenders)s?\b/],
  ["office", /\b(office|desk|chair|furniture|cabinet|shredder|kettle|fridge|tv)s?\b/],
];
/** A type from what a sheet says ("Laptop", "Power tools", "IT"), or a guess from the name. */
export function typeFrom(t: string | null | undefined, name?: string | null): AssetType {
  const s = (t ?? "").trim().toLowerCase();
  if (s) {
    const exact = (Object.entries(ASSET_TYPES) as [AssetType, string][]).find(([k, l]) => k === s.replace(/\s+/g, "_") || l.toLowerCase() === s || `${l.toLowerCase()}s` === s);
    if (exact) return exact[0];
    const w = TYPE_WORDS.find(([, re]) => re.test(s));
    if (w) return w[0];
  }
  const n = (name ?? "").toLowerCase();
  return TYPE_WORDS.find(([, re]) => re.test(n))?.[0] ?? "other";
}
export function statusFrom(t: string | null | undefined): AssetStatus {
  const s = (t ?? "").trim().toLowerCase();
  if (!s) return "in_use";
  const exact = (Object.entries(ASSET_STATUS) as [AssetStatus, string][]).find(([k, l]) => k === s.replace(/\s+/g, "_") || l.toLowerCase() === s);
  if (exact) return exact[0];
  if (/repair|broken|faulty/.test(s)) return "repair";
  if (/lost|stolen|missing/.test(s)) return "lost";
  if (/dispos|scrap|sold|written off|write off/.test(s)) return "disposed";
  if (/spare|store|stock/.test(s)) return "spare";
  return "in_use";
}

export type Company = { id: number; name: string; shortName: string | null };
/** A company from what a sheet says: "PSG", "TWS", "The Workshop Stoke", "Production Solutions Group Ltd". */
export function companyFrom(t: string | null | undefined, companies: Company[], fallback: number | null): number | null {
  const s = (t ?? "").trim().toLowerCase();
  if (!s) return fallback;
  const c = companies.find(c => c.shortName?.toLowerCase() === s || c.name.toLowerCase() === s)
    ?? companies.find(c => c.name.toLowerCase().startsWith(s) || s.startsWith(c.name.toLowerCase()))
    ?? (/\b(tws|workshop)\b/.test(s) ? companies.find(c => /workshop stoke/i.test(c.name) || c.shortName?.toUpperCase() === "TWS") : undefined)
    ?? (/\b(psg|production solutions)\b/.test(s) ? companies.find(c => /^production solutions group/i.test(c.name) || c.shortName?.toUpperCase() === "PSG") : undefined);
  return c?.id ?? null;
}

export type ImportRow = { line: number; number: string | null; asset: Partial<AssetIn> | null; error: string | null };
/** Every row of a sheet read into assets (or why not), before anything is saved. */
export function readImport(rows: unknown[][], companies: Company[], defaultCompany: number | null): { rows: ImportRow[]; error: string | null } {
  const cells = rows.map(r => r.map(c => (c instanceof Date ? c : c == null ? "" : typeof c === "object" && "text" in (c as object) ? String((c as { text: unknown }).text) : typeof c === "object" && "result" in (c as object) ? (c as { result: unknown }).result : c)));
  const headAt = cells.findIndex(r => Object.keys(mapHeadings(r.map(String))).includes("name"));
  if (headAt < 0) return { rows: [], error: "No heading row with a Name (or Item or Description) column. Put the headings on the first row." };
  const map = mapHeadings(cells[headAt].map(String));
  const out: ImportRow[] = [];
  for (let i = headAt + 1; i < cells.length; i++) {
    const r = cells[i];
    const get = (k: string) => (k in map ? r[map[k]] : undefined);
    const str = (k: string) => { const v = get(k); return v == null || v === "" ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim(); };
    if (r.every(c => c === "" || c == null)) continue;
    if (out.length >= MAX_IMPORT_ROWS) return { rows: out, error: `${MAX_IMPORT_ROWS} rows at most in one import: split the sheet` };
    const num = str("number") ? cleanAssetNumber(str("number")) : null;
    try {
      if (num && !validAssetNumber(num)) throw new AssetInputError(`The asset number "${str("number")}" has characters a label can't hold`);
      const entityId = companyFrom(str("company"), companies, defaultCompany);
      if (!entityId) throw new AssetInputError(str("company") ? `No company "${str("company")}": use PSG or TWS` : "No company: add a Company column or pick one for the whole sheet");
      const name = str("name");
      const asset = parseAsset({
        entityId, type: typeFrom(str("type"), name), name, make: str("make"), model: str("model"), serial: str("serial"), supplierName: str("supplierName"),
        boughtAt: get("boughtAt") instanceof Date ? get("boughtAt") : str("boughtAt"), cost: str("cost"), warrantyEnd: get("warrantyEnd") instanceof Date ? get("warrantyEnd") : str("warrantyEnd"),
        sageRef: str("sageRef"), replacementValue: str("replacementValue"), location: str("location"), status: statusFrom(str("status")), notes: str("notes"),
      });
      out.push({ line: i + 1, number: num, asset, error: null });
    } catch (e) {
      out.push({ line: i + 1, number: num, asset: null, error: e instanceof Error ? e.message : "Couldn't read this row" });
    }
  }
  // The same number twice in one sheet
  const seen = new Map<string, number>();
  for (const r of out) if (r.number && !r.error) { if (seen.has(r.number)) r.error = `Asset number ${r.number} is also on row ${seen.get(r.number)}`; else seen.set(r.number, r.line); }
  return { rows: out, error: out.length ? null : "The sheet has headings but no rows" };
}

/** Assets matching a search: number, name, make, model, serial, location or supplier. */
export function matches(a: { number: string; name: string; make: string | null; model: string | null; serial: string | null; location: string | null; supplierName: string | null; issues?: { personName: string }[] }, q: string) {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  return [a.number, a.name, a.make, a.model, a.serial, a.location, a.supplierName, ...(a.issues ?? []).map(i => i.personName)].some(v => v?.toLowerCase().includes(s));
}
