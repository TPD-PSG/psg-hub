// Tenders and bids, stage 3 (4 Dec 2026): a bid's questions, the plain rules. Shared by routes,
// pages and tests; no imports, so tests can load it directly.

export const Q_STATUSES = [
  ["not_started", "Not started"],
  ["drafted", "Drafted"],
  ["library", "From library"],
  ["review", "Needs review"],
  ["ready", "Ready"],
] as const;
export type QStatus = (typeof Q_STATUSES)[number][0];
export const Q_STATUS_LABEL: Record<string, string> = Object.fromEntries(Q_STATUSES);
/** Chip tone per status (the mock-up: drafted amber, needs review amber, not started red, library and ready green). */
export const Q_STATUS_TONE: Record<string, "good" | "warn" | "bad"> = { not_started: "bad", drafted: "warn", library: "good", review: "warn", ready: "good" };

export const DOC_KINDS = [
  ["itt", "Invitation to tender"],
  ["spec", "Specification"],
  ["pricing", "Pricing schedule"],
  ["contract", "Contract terms"],
  ["form", "Form to fill in"],
  ["clarification", "Clarification"],
  ["other", "Other"],
] as const;
export const DOC_KIND_LABEL: Record<string, string> = Object.fromEntries(DOC_KINDS);
export const isDocKind = (k: unknown): k is string => typeof k === "string" && DOC_KINDS.some(([x]) => x === k);

export const wordCount = (s: string | null | undefined) => (s ?? "").trim().split(/\s+/).filter(Boolean).length;

/** Words and characters against the buyer's limit. pct is of the tighter limit; over = past it. */
export function limitState(text: string, wordLimit: number | null, charLimit: number | null) {
  const words = wordCount(text), chars = text.trim().length;
  const parts = [wordLimit ? words / wordLimit : null, charLimit ? chars / charLimit : null].filter((x): x is number => x !== null);
  const pct = parts.length ? Math.max(...parts) : null;
  return { words, chars, pct, over: pct !== null && pct > 1 };
}

/** How many questions are Ready, for the bid's tiles ("2 of 7 ready"). */
export const readyCount = (qs: { status: string }[]) => ({ ready: qs.filter(q => q.status === "ready").length, total: qs.length });

/** The status after an answer's text is saved. Ready answers lose their approval when changed. */
export function statusAfterSave(current: string, text: string, source: "edit" | "library" | "ai"): QStatus {
  if (!text.trim()) return "not_started";
  if (source === "ai") return "drafted";
  if (source === "library" && (current === "not_started" || current === "library")) return "library";
  if (current === "review") return "review";
  if (current === "library" && source === "edit") return "drafted";
  return current === "not_started" || current === "ready" ? "drafted" : (current as QStatus);
}

// ── Library suggestions ───────────────────────────────────────────────────────

const STOP = new Set("about above after again against also among answer applicant approach bidder bidders could describe detail details does each explain from have into including include please provide question response should state that their there these this those through tender tenderer under what when where which while will with within would your yours ours other such than then them they been being more most must only same some very".split(" "));
const words = (s: string) => new Set((s.toLowerCase().match(/[a-z][a-z-]{3,}/g) ?? []).map(w => w.replace(/(ies|es|s|ing|ed)$/, "")).filter(w => w.length > 3 && !STOP.has(w)));

/** Library items most like a question (title and topic count most). Up to n with something in common. */
export function rankLibrary<T extends { title: string; text?: string | null; topic?: string | null; extra?: string | null }>(q: { wording: string; guidance?: string | null }, items: T[], n = 4): T[] {
  const want = words(`${q.wording} ${q.guidance ?? ""}`);
  if (!want.size) return [];
  const score = (it: T) => {
    let s = 0;
    for (const w of words(`${it.title} ${it.topic ?? ""}`)) if (want.has(w)) s += 3;
    for (const w of words(`${it.text ?? ""} ${it.extra ?? ""}`)) if (want.has(w)) s += 1;
    return s;
  };
  return items.map(it => ({ it, s: score(it) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, n).map(x => x.it);
}

type CaseLike = { title: string; client: string | null; venue: string | null; startDate: string | Date | null; audience: number | null; sectors: string | null; whatWeDid: string | null; results: string | null; okToName: boolean };
/** A case study as a paragraph for an answer. The client is only named when they've said OK. */
export function caseStudyText(c: CaseLike): string {
  const year = c.startDate ? new Date(c.startDate).getUTCFullYear() : null;
  const who = c.okToName && c.client ? c.client : c.sectors ? `a ${c.sectors.split(", ")[0]} client` : "a client";
  // The event's name can give the client away, so it's a placeholder until they've said OK
  const head = `Case study: ${c.okToName ? c.title : "[event: client not yet cleared to name]"}`;
  const facts = [`for ${who}`, c.venue ? `at ${c.venue}` : null, year ? `in ${year}` : null, c.audience ? `for an audience of ${c.audience.toLocaleString("en-GB")}` : null].filter(Boolean).join(" ");
  return [`${head}, ${facts}.`, c.whatWeDid, c.results].filter(Boolean).join("\n\n");
}

// ── Questions read from the buyer's documents (AI, checked by a person) ──────────

export type ReadQuestion = { number: string; wording: string; weighting: number | null; wordLimit: number | null; charLimit: number | null; guidance: string | null };
const num = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) && v > 0 && v <= max ? v : null);

/** Tidy what AI read: drop blanks and repeats, keep limits sensible. */
export function cleanRead(raw: unknown): ReadQuestion[] {
  const list = Array.isArray(raw) ? raw : [];
  const seen = new Set<string>();
  const out: ReadQuestion[] = [];
  for (const r of list) {
    const o = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
    const wording = typeof o.wording === "string" ? o.wording.trim().slice(0, 4000) : "";
    if (!wording) continue;
    const number = (typeof o.number === "string" ? o.number.trim() : typeof o.number === "number" ? String(o.number) : "").slice(0, 20) || String(out.length + 1);
    const key = `${number}|${wording.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const w = num(o.wordLimit, 20000), c = num(o.charLimit, 100000);
    out.push({
      number, wording,
      weighting: num(o.weighting, 100),
      wordLimit: w ? Math.round(w) : null, charLimit: c ? Math.round(c) : null,
      guidance: typeof o.guidance === "string" && o.guidance.trim() ? o.guidance.trim().slice(0, 3000) : null,
    });
  }
  return out.slice(0, 120);
}

/** Sort buyer numbers naturally: 2 < 2.1 < 2.10 < 10. */
export function compareNumbers(a: string, b: string): number {
  const pa = a.split(/[^0-9]+/).filter(Boolean).map(Number), pb = b.split(/[^0-9]+/).filter(Boolean).map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if (pa[i] === undefined) return -1;
    if (pb[i] === undefined) return 1;
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return a.localeCompare(b);
}
