// Apps development stage 8 (15 Dec 2026): an app's "Rules and brand" tab, worked out without the database. Pure (tested).
//
// - Legal documents: each version is a record (version, the date it took effect, a link to the live page and/or a
//   file). The current one of a kind is the latest live version that has taken effect. Privacy and terms are needed
//   once an app is launching or live; a DPIA too when it holds children's data (e.g. Stagestruck).
// - Decisions log: what was decided, when, why and by whom.
// - Prices and fees: what customers pay now, with earlier prices kept once they've ended.
// - Brand kit: the app's Marketing brand (logos and colour come from there), its taglines, and whether it carries
//   "A Production Solutions Group product".

export const DOC_KINDS = [
  { key: "privacy", label: "Privacy notice" },
  { key: "terms", label: "Terms of service" },
  { key: "cookies", label: "Cookie policy" },
  { key: "accessibility", label: "Accessibility statement" },
  { key: "dataprocessing", label: "Data processing agreement" },
  { key: "dpia", label: "DPIA (children's data)" },
  { key: "appstore", label: "App Store listing" },
  { key: "other", label: "Other" },
] as const;
export type DocKind = (typeof DOC_KINDS)[number]["key"];
export const docKindLabel = (k: string) => DOC_KINDS.find(d => d.key === k)?.label ?? k;
const isKind = (k: unknown): k is DocKind => DOC_KINDS.some(d => d.key === k);
export type DocStatus = "live" | "draft";

export type LegalDocView = {
  id: number; kind: DocKind; title: string | null; version: string; effectiveOn: string; status: DocStatus;
  url: string | null; fileName: string | null; hasFile: boolean; note: string | null; addedBy: string | null; createdAt: string;
};
export type DecisionView = { id: number; decidedOn: string; title: string; why: string | null; who: string | null; createdAt: string };
export type PriceView = { id: number; name: string; price: string; fromDate: string | null; untilDate: string | null; note: string | null };
export type BrandChoice = { id: number; name: string; color: string | null; website: string | null };
export type BrandKitView = {
  brand: (BrandChoice & { logos: { id: number; title: string }[] }) | null;
  psgLine: boolean; taglines: string[]; childrensData: boolean;
};
export type RulesView = { docs: LegalDocView[]; decisions: DecisionView[]; prices: PriceView[]; kit: BrandKitView; brands: BrandChoice[] };

/** The kinds this app must have: privacy and terms once launching or live, plus a DPIA when it holds children's data. */
export function neededKinds(stage: string, childrensData: boolean): DocKind[] {
  const out: DocKind[] = [];
  if (stage === "launching" || stage === "live") out.push("privacy", "terms");
  if (childrensData) out.push("dpia");
  return out;
}

/** The current version of each kind: the latest live one that has taken effect by `today` (a later one waits). */
export function currentDocs(docs: LegalDocView[], today: string): Map<DocKind, LegalDocView> {
  const out = new Map<DocKind, LegalDocView>();
  for (const d of docs) {
    if (d.status !== "live" || d.effectiveOn > today) continue;
    const cur = out.get(d.kind);
    if (!cur || d.effectiveOn > cur.effectiveOn || (d.effectiveOn === cur.effectiveOn && d.id > cur.id)) out.set(d.kind, d);
  }
  return out;
}

/** What's missing, in words, for the kinds it needs (e.g. "Terms of service not written yet"). */
export function docGaps(docs: LegalDocView[], stage: string, childrensData: boolean, today: string): string[] {
  const cur = currentDocs(docs, today);
  return neededKinds(stage, childrensData).filter(k => !cur.has(k)).map(k => `${docKindLabel(k)} not written yet`);
}

/** Prices on now (from on or before today, not ended), then earlier ones, newest first. */
export function splitPrices(prices: PriceView[], today: string): { now: PriceView[]; later: PriceView[]; ended: PriceView[] } {
  const now: PriceView[] = [], later: PriceView[] = [], ended: PriceView[] = [];
  for (const p of prices) {
    if (p.untilDate && p.untilDate < today) ended.push(p);
    else if (p.fromDate && p.fromDate > today) later.push(p);
    else now.push(p);
  }
  ended.sort((a, b) => (b.untilDate ?? "").localeCompare(a.untilDate ?? ""));
  return { now, later, ended };
}

// ── Reading what's typed in ──────────────────────────────────────────────────────────────────────────────
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) || null : null);
const okDate = (v: string) => DATE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
function url(v: unknown): string | null | { error: string } {
  const t = text(v, 500);
  if (!t) return null;
  const u = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  try { const p = new URL(u); return p.protocol === "https:" || p.protocol === "http:" ? p.toString() : { error: "The link must be a web address" }; }
  catch { return { error: "The link must be a web address" }; }
}

export type DocPatch = { kind?: DocKind; title?: string | null; version?: string; effectiveOn?: string; status?: DocStatus; url?: string | null; note?: string | null };
export function parseDoc(b: unknown, creating: boolean): { patch: DocPatch } | { error: string } {
  const o = (b && typeof b === "object" ? b : {}) as Record<string, unknown>;
  const patch: DocPatch = {};
  if (creating || "kind" in o) { if (!isKind(o.kind)) return { error: "Pick which document it is" }; patch.kind = o.kind; }
  if (creating || "version" in o) { const v = text(o.version, 40); if (!v) return { error: "Give it a version, e.g. 1.0" }; patch.version = v; }
  if (creating || "effectiveOn" in o) { const d = typeof o.effectiveOn === "string" ? o.effectiveOn.trim() : ""; if (!okDate(d)) return { error: "Give the date it took effect" }; patch.effectiveOn = d; }
  if ("status" in o || creating) { const s = o.status ?? "live"; if (s !== "live" && s !== "draft") return { error: "Live or draft" }; patch.status = s; }
  if ("title" in o) patch.title = text(o.title, 120);
  if ("note" in o) patch.note = text(o.note, 500);
  if ("url" in o) { const u = url(o.url); if (u && typeof u === "object") return u; patch.url = u; }
  return { patch };
}

export type DecisionPatch = { decidedOn?: string; title?: string; why?: string | null; who?: string | null };
export function parseDecision(b: unknown, creating: boolean): { patch: DecisionPatch } | { error: string } {
  const o = (b && typeof b === "object" ? b : {}) as Record<string, unknown>;
  const patch: DecisionPatch = {};
  if (creating || "title" in o) { const t = text(o.title, 300); if (!t) return { error: "Say what was decided" }; patch.title = t; }
  if (creating || "decidedOn" in o) { const d = typeof o.decidedOn === "string" ? o.decidedOn.trim() : ""; if (!okDate(d)) return { error: "Give the date it was decided" }; patch.decidedOn = d; }
  if ("why" in o) patch.why = text(o.why, 2000);
  if ("who" in o) patch.who = text(o.who, 120);
  return { patch };
}

export type PricePatch = { name?: string; price?: string; fromDate?: string | null; untilDate?: string | null; note?: string | null };
export function parsePrice(b: unknown, creating: boolean): { patch: PricePatch } | { error: string } {
  const o = (b && typeof b === "object" ? b : {}) as Record<string, unknown>;
  const patch: PricePatch = {};
  if (creating || "name" in o) { const t = text(o.name, 120); if (!t) return { error: "Say what the price is for, e.g. Booking fee" }; patch.name = t; }
  if (creating || "price" in o) { const t = text(o.price, 160); if (!t) return { error: "Give the price, e.g. 75p a ticket + 2.5%" }; patch.price = t; }
  for (const k of ["fromDate", "untilDate"] as const) {
    if (!(k in o)) continue;
    const d = typeof o[k] === "string" ? (o[k] as string).trim() : "";
    if (d && !okDate(d)) return { error: k === "fromDate" ? "The From date isn't a date" : "The Until date isn't a date" };
    patch[k] = d || null;
  }
  if (patch.fromDate && patch.untilDate && patch.untilDate < patch.fromDate) return { error: "Until must be on or after From" };
  if ("note" in o) patch.note = text(o.note, 300);
  return { patch };
}

export type KitPatch = { brandId?: number | null; psgLine?: boolean; taglines?: string; childrensData?: boolean };
export function parseKit(b: unknown): { patch: KitPatch } | { error: string } {
  const o = (b && typeof b === "object" ? b : {}) as Record<string, unknown>;
  const patch: KitPatch = {};
  if ("brandId" in o) { const n = o.brandId == null || o.brandId === "" ? null : Number(o.brandId); if (n !== null && (!Number.isInteger(n) || n < 1)) return { error: "Pick a Marketing brand" }; patch.brandId = n; }
  if ("psgLine" in o) patch.psgLine = o.psgLine === true;
  if ("childrensData" in o) patch.childrensData = o.childrensData === true;
  if ("taglines" in o) {
    const lines = (Array.isArray(o.taglines) ? o.taglines : typeof o.taglines === "string" ? o.taglines.split("\n") : []).map(l => String(l).trim().slice(0, 160)).filter(Boolean).slice(0, 10);
    patch.taglines = JSON.stringify(lines);
  }
  return { patch };
}
export const readTaglines = (s: string | null | undefined): string[] => { try { const v = JSON.parse(s ?? "[]"); return Array.isArray(v) ? v.filter(x => typeof x === "string") : []; } catch { return []; } };

// Files on a legal document version: PDF, Word, text or a picture, up to 10 MB.
export const DOC_FILE_MAX = 10 * 1024 * 1024;
export const DOC_FILE_TYPES: Record<string, string> = {
  "application/pdf": "pdf", "application/msword": "doc", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "text/plain": "txt", "text/markdown": "md", "image/png": "png", "image/jpeg": "jpg",
};
export function docFileProblem(name: string, mime: string, size: number): string | null {
  if (!size) return "The file is empty";
  if (size > DOC_FILE_MAX) return "Files can be up to 10 MB";
  if (!DOC_FILE_TYPES[mime]) return "Use a PDF, Word, text or picture file";
  if (!name.trim()) return "The file needs a name";
  return null;
}

/** A history line for a document version. */
export const docLine = (d: { kind: string; version: string; effectiveOn: string; status: string }) =>
  `${docKindLabel(d.kind)} ${d.version} (from ${d.effectiveOn}${d.status === "draft" ? ", draft" : ""})`;
