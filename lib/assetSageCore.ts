// Assets stage 10 (15 Dec 2026): the Sage link's plain rules. Which nominal codes are fixed-asset purchases,
// what type of asset a bill line probably is, and reading Sage 50's Fixed Asset Register report for book values.
export class SageAssetError extends Error {}

/** Sage 50's fixed-asset cost codes (not property, not the depreciation codes). */
export const ASSET_NOMINALS: Record<string, string> = { "0020": "Plant and machinery", "0030": "Office equipment", "0040": "Furniture and fixtures", "0050": "Motor vehicles" };
export const isAssetNominal = (code: string | null | undefined) => !!code && code in ASSET_NOMINALS;

const IT = /\b(laptop|macbook|notebook|ipad|tablet|iphone|phone|mobile|monitor|screen|pc|desktop|imac|mac mini|printer|router|switch|server|nas|surface|dell|lenovo|hp elitebook|thinkpad|camera)\b/i;
const TOOL = /\b(drill|driver|saw|sander|grinder|router|nailer|multi-?tool|planer|jigsaw|impact|makita|dewalt|festool|milwaukee|hilti|bosch)\b/i;
const PPE = /\b(harness|lanyard|helmet|hard hat|gloves|boots|hi-?vis|respirator|ear defenders)\b/i;

/** The asset type a bill line most likely is. */
export function guessType(code: string | null | undefined, text: string): string {
  if (code === "0050") return "vehicle";
  if (PPE.test(text)) return "ppe";
  if (IT.test(text) && !TOOL.test(text)) return "it";
  if (TOOL.test(text)) return "power_tool";
  if (code === "0020") return "machine";
  return code === "0030" && IT.test(text) ? "it" : "office";
}

/** A line's code: its own, else the bill's, else the supplier's default. */
export const lineNominal = (line: string | null | undefined, bill: string | null | undefined, supplier: string | null | undefined) => line || bill || supplier || null;

const num = (v: unknown) => {
  if (typeof v === "number") return v;
  const s = String(v ?? "").replace(/[£,\s]/g, "").replace(/^\((.*)\)$/, "-$1");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

/** Sage 50's Fixed Asset Register (CSV or a sheet's rows): each asset's reference and net book value.
 *  Looks for a heading row with a reference column (Reference, Asset Ref, Ref) and a book value column
 *  (Net Book Value, NBV, Book Value); a Description column is kept to help match. */
export function parseBookValues(rows: unknown[][]): { ref: string; description: string | null; bookValue: number }[] {
  const t = (v: unknown) => String(v ?? "").trim();
  const head = rows.findIndex(r => r.some(c => /^(asset\s*)?ref(erence)?\.?$/i.test(t(c))) && r.some(c => /(net\s*)?book\s*value|^nbv$/i.test(t(c))));
  if (head < 0) throw new SageAssetError("That doesn't look like Sage's Fixed Asset Register: it needs a Reference column and a Net Book Value column");
  const h = rows[head].map(t);
  const refCol = h.findIndex(c => /^(asset\s*)?ref(erence)?\.?$/i.test(c));
  const nbvCol = h.findIndex(c => /net\s*book\s*value|^nbv$/i.test(c)) >= 0 ? h.findIndex(c => /net\s*book\s*value|^nbv$/i.test(c)) : h.findIndex(c => /book\s*value/i.test(c));
  const descCol = h.findIndex(c => /^desc(ription)?$/i.test(c));
  const out: { ref: string; description: string | null; bookValue: number }[] = [];
  for (const r of rows.slice(head + 1)) {
    const ref = t(r[refCol]).toUpperCase();
    const v = num(r[nbvCol]);
    if (!ref || v == null || /^total/i.test(ref)) continue;
    out.push({ ref, description: descCol >= 0 ? t(r[descCol]) || null : null, bookValue: Math.round(v * 100) / 100 });
  }
  return out;
}
