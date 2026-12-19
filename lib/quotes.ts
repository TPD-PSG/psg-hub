// Quote rules shared by the quote API, editor and PDF.
import { startFor, nextInRun, nextRef } from "./numberStart.ts";

export const JOB_TYPES = [
  { key: "pm", label: "Production management" },
  { key: "workshop", label: "Workshop build" },
  { key: "haulage", label: "Haulage (Night Run)" },
  { key: "events", label: "Events" }, // events stage 1.4: a won Events quote becomes an event
  { key: "other", label: "Other" },
] as const;
export const jobTypeLabel = (k: string) => JOB_TYPES.find(t => t.key === k)?.label ?? k;
export const QUOTE_STATUSES = ["draft", "sent", "accepted", "declined"] as const;

export type LineInput = { section: string | null; description: string; quantity: number; unit: string | null; unitCost: number; unitPrice: number };
/** A quote line's type and how it shows on the client's PDF (workshop quoting, 28 Nov 2026). */
export type LineDisplay = { kind: string | null; hideLine: boolean; hidePrice: boolean; leaveOut: boolean };
type LineLike = { quantity: number; unitCost: number; unitPrice: number; leaveOut?: boolean };

/** Types to pick for a whole item on the PDF (one price per item); any other wording can be typed (17 Dec 2026, Toby). */
export const ITEM_TYPES = ["Build", "Set Electrics", "Service", "Design", "Paint & finish", "Installation", "Labour", "Materials", "Transport", "Hire", "Misc"] as const;
/** The saved item types: a tidy { item name: type } or nothing. */
export function readSectionTypes(v: unknown): Record<string, string> | null {
  let o: unknown = v;
  if (typeof v === "string") { try { o = JSON.parse(v); } catch { return null; } }
  if (!o || typeof o !== "object" || Array.isArray(o)) return null;
  const out: Record<string, string> = {};
  for (const [k, t] of Object.entries(o as Record<string, unknown>).slice(0, 200)) {
    const name = k.trim(), type = typeof t === "string" ? t.trim().slice(0, 40) : "";
    if (name && type) out[name.toLowerCase()] = type;
  }
  return Object.keys(out).length ? out : null;
}

export const LINE_KINDS = [
  { key: "material", label: "Material" },
  { key: "labour", label: "Labour" },
  { key: "misc", label: "Misc" },
] as const;
const MATERIAL_SECTIONS = ["timber", "sheet materials", "steel & metal", "paint & finishes", "fixings & hardware", "fabric & soft goods", "consumables", "materials", "tools & kit"];
/** A sensible type for a new line: time units are labour, known material sections are material. */
export function defaultKind(section: string | null | undefined, unit: string | null | undefined): "material" | "labour" | "misc" {
  const s = (section ?? "").trim().toLowerCase(), u = (unit ?? "").trim().toLowerCase();
  if (/^(hours?|hrs?|days?|weeks?)$/.test(u) || ["labour", "design"].includes(s)) return "labour";
  if (MATERIAL_SECTIONS.includes(s) || /^(sheets?|lengths?|m|m²|m³|kg|l|rolls?|packs?|boxes|tins?)$/.test(u)) return "material";
  return "misc";
}

/** Cost, sell (net), VAT, total and margin for a set of lines. Items left out don't count. */
export function quoteTotals(allLines: LineLike[], vatRate: number) {
  const lines = allLines.filter(l => !l.leaveOut);
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const cost = r2(lines.reduce((s, l) => s + l.quantity * l.unitCost, 0));
  const net = r2(lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0));
  const vat = r2((net * vatRate) / 100);
  const margin = r2(net - cost);
  return { cost, net, vat, gross: r2(net + vat), margin, marginPct: net ? (margin / net) * 100 : null };
}

/** Quote lines: as parseLines, plus each line's type and mutes. */
export function parseQuoteLines(raw: unknown): { lines: (LineInput & LineDisplay)[] } | { error: string } {
  const parsed = parseLines(raw);
  if ("error" in parsed) return parsed;
  const src = raw as Record<string, unknown>[];
  const lines = parsed.lines.map((l, i) => {
    const r = src[i] ?? {};
    const kind = LINE_KINDS.some(k => k.key === r.kind) ? (r.kind as string) : defaultKind(l.section, l.unit);
    return { ...l, kind, hideLine: r.hideLine === true, hidePrice: r.hidePrice === true, leaveOut: r.leaveOut === true };
  });
  // Leaving out is per item: if any line of an item is left out, the whole item is. A line with no
  // item is left out on its own (audit 1 Dec: it used to be quietly put back in)
  const out = new Set(lines.filter(l => l.leaveOut && l.section).map(l => (l.section ?? "").toLowerCase()));
  for (const l of lines) l.leaveOut = l.section ? out.has(l.section.toLowerCase()) : l.leaveOut;
  return { lines };
}

/** Clean a list of lines from a request body, or say what's wrong. */
export function parseLines(raw: unknown): { lines: LineInput[] } | { error: string } {
  if (!Array.isArray(raw)) return { error: "Lines must be a list" };
  if (raw.length > 300) return { error: "Too many lines" };
  const lines: LineInput[] = [];
  for (const [i, l] of raw.entries()) {
    const description = typeof l?.description === "string" ? l.description.trim() : "";
    if (!description) return { error: `Line ${i + 1} needs a description` };
    const n = (v: unknown, d = 0) => (v === "" || v == null ? d : Number(v));
    const quantity = n(l.quantity, 1), unitCost = n(l.unitCost), unitPrice = n(l.unitPrice);
    if (![quantity, unitCost, unitPrice].every(Number.isFinite)) return { error: `Line ${i + 1}: numbers only for quantity, cost and price` };
    const t = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 80) : null);
    lines.push({ section: t(l.section), description: description.slice(0, 500), quantity, unit: t(l.unit), unitCost, unitPrice });
  }
  return { lines };
}

/** Next number like Q-2026-437 / J-2026-512 / PO-2026-301: one after the highest used this year, starting part-way up (see numberStart). Purchase orders still use this. */
export function nextNumber(prefix: "Q" | "J" | "PO", year: number, existing: string[]): string {
  const re = new RegExp(`^${prefix}-${year}-(\\d+)$`);
  const max = existing.reduce((m, s) => Math.max(m, Number(re.exec(s)?.[1] ?? 0)), 0);
  return `${prefix}-${year}-${String(nextInRun(max, startFor(prefix, year))).padStart(3, "0")}`;
}

/** New numbers from 6 Dec 2026: sales quotes S-26-437; jobs by kind, four digits: PM-26-4821
 *  (production management), TWS-26-2614 (workshop builds), NR-26-… (haulage), J-26-… (other).
 *  Numbers issued before keep them. */
export const JOB_PREFIX: Record<string, string> = { pm: "PM", workshop: "TWS", haulage: "NR", other: "J" };
export const jobPrefix = (jobType?: string | null) => JOB_PREFIX[jobType ?? ""] ?? "J";
export type RefKind = { kind: "quote" } | { kind: "job"; jobType?: string | null };
export const refPrefixOf = (k: RefKind) => (k.kind === "quote" ? "S" : jobPrefix(k.jobType));
/** The next sales-quote or job number this year, from the numbers already used. */
export function nextRefFor(k: RefKind, year: number, existing: string[]) {
  return nextRef(refPrefixOf(k), year, k.kind === "quote" ? 3 : 4, existing);
}
