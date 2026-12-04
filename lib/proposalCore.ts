// Tenders and bids, stage 5 (4 Dec 2026): the proposal document. Shared by the server, the page,
// the PDF and the tests. A proposal is an ordered list of sections; each kind says where its words
// come from (live from Questions, the library, the CVs, the compliance register) or that they're
// written for this bid.

export const SECTION_KINDS = [
  ["cover", "Cover"],
  ["summary", "Executive summary"],
  ["about", "About us"],
  ["question", "Answer to a question"],
  ["library", "Library answer"],
  ["cases", "Case studies"],
  ["team", "Team"],
  ["policies", "Health, safety and policies"],
  ["price", "Price summary"],
  ["text", "Your own text"],
] as const;
export type SectionKind = (typeof SECTION_KINDS)[number][0];
export const SECTION_KIND_LABEL: Record<string, string> = Object.fromEntries(SECTION_KINDS);
export const isSectionKind = (k: unknown): k is SectionKind => typeof k === "string" && SECTION_KINDS.some(([x]) => x === k);

/** The kinds whose main words are typed in here (the others pull live content; their text is an optional intro). */
export const OWN_TEXT_KINDS: SectionKind[] = ["summary", "text", "price", "cover"];

/** Words like "[client name]" that still need a person. */
export const PLACEHOLDER_RE = /\[[^\[\]\n]{1,80}\]/g;
export const placeholders = (s: string | null | undefined) => (s ?? "").match(PLACEHOLDER_RE) ?? [];

/** Pull a short heading out of a buyer's question: "3.2 Describe your approach to…" → "Your approach to…". */
export function titleFromQuestion(wording: string, max = 60): string {
  let t = wording.replace(/\s+/g, " ").trim().replace(/^(q(uestion)?\s*)?\d+(\.\d+)*[.):]?\s+/i, "").replace(/^(please\s+)?(describe|explain|set out|outline|tell us about|provide details of|detail|demonstrate)\s+/i, "");
  t = t.replace(/^(how\s+)?you(r)?\s+/i, m => (/your/i.test(m) ? "Your " : "How you "));
  t = t.replace(/[.?:;].*$/, "");
  if (t.length > max) t = t.slice(0, max).replace(/\s+\S*$/, "") + "…";
  return t ? t[0].toUpperCase() + t.slice(1) : "Answer";
}

export type Block = { t: "h" | "p" | "li"; text: string };
/** Text as blocks: blank lines split paragraphs; "- " or "• " lines are bullets; "## " lines are subheadings. */
export function blocks(s: string | null | undefined): Block[] {
  const out: Block[] = [];
  let para: string[] = [];
  const flush = () => { if (para.length) out.push({ t: "p", text: para.join(" ") }); para = []; };
  for (const raw of (s ?? "").replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    const h = line.match(/^#{1,3}\s+(.*)$/);
    const li = line.match(/^(?:[-•*]|\d+[.)])\s+(.*)$/);
    if (h) { flush(); out.push({ t: "h", text: h[1] }); }
    else if (li) { flush(); out.push({ t: "li", text: li[1] }); }
    else para.push(line);
  }
  flush();
  return out;
}

/** Two-digit section numbers, as on the mock-up ("05 · VENUE PLAN"); the cover isn't numbered. */
export function numbering<T extends { kind: string }>(sections: T[]): (string | null)[] {
  let n = 0;
  return sections.map(s => (s.kind === "cover" ? null : String(++n).padStart(2, "0")));
}

export const IMAGE_TYPES = ["image/png", "image/jpeg"]; // what jsPDF can draw
export const IMAGE_MAX = 8 * 1024 * 1024;
export const VERSION_MAX = 40 * 1024 * 1024;

export const idList = (s: string | null | undefined): number[] => {
  try { const v = JSON.parse(s ?? "[]"); return Array.isArray(v) ? v.filter(Number.isInteger) : []; } catch { return []; }
};
