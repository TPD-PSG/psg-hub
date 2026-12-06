// Marketing stage 2b (6 Dec 2026): Google Search Console keyword tracking and SEO to-dos. Pure rules:
// the weeks figures are taken for, the Search Console request, reading its answer, position changes,
// and the to-dos the figures suggest. The database and Google side is lib/marketingSeo.ts.
// (No imports, so the tests can load it directly.)
const ukYmd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const addDays = (ymd: string, n: number) => { const t = new Date(`${ymd}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

// Search Console's figures settle about three days late, so a week is read once it's 3 days old.
export const SETTLE_DAYS = 3;

/** The latest full week (Monday to Sunday) whose figures have settled. */
export function settledWeek(now = new Date()): { start: string; end: string } {
  const today = ukYmd(now);
  const ready = addDays(today, -SETTLE_DAYS);
  const wd = (new Date(`${ready}T12:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  const end = wd === 6 ? ready : addDays(ready, -wd - 1);
  return { start: addDays(end, -6), end };
}

/** A keyword as typed: trimmed, single-spaced, lower case, 2–80 characters. */
export function cleanTerm(raw: unknown): string | null {
  const t = String(raw ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  return t.length >= 2 && t.length <= 80 ? t : null;
}

export const MAX_KEYWORDS = 50;
/** A page address: a full http(s) URL, or empty (null). false when it isn't one. */
export function cleanPage(v: unknown): string | null | false {
  if (v == null || v === "") return null;
  const s = String(v).trim();
  return /^https?:\/\/[^\s]+$/i.test(s) && s.length <= 500 ? s : false;
}

/** A Search Console property: a domain property (sc-domain:example.com) or a URL prefix (https://…/). */
export function cleanSite(raw: unknown): string | null {
  const s = String(raw ?? "").trim();
  if (/^sc-domain:[a-z0-9.-]+\.[a-z]{2,}$/i.test(s)) return s.toLowerCase();
  if (/^https?:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/[^\s]*)?$/i.test(s)) return s.endsWith("/") ? s : `${s}/`;
  return null;
}

/** The body for searchAnalytics.query: by query and page, for one week, UK web search. */
export function queryBody(start: string, end: string, terms?: string[]) {
  return {
    startDate: start, endDate: end, type: "web", dimensions: ["query", "page"], rowLimit: 5000, dataState: "final",
    ...(terms?.length ? { dimensionFilterGroups: [{ groupType: "or", filters: terms.slice(0, 20).map(t => ({ dimension: "query", operator: "equals", expression: t })) }] } : {}),
  };
}

export type ScRow = { query: string; page: string; clicks: number; impressions: number; ctr: number; position: number };
/** Read Search Console's rows into plain records. */
export function readRows(r: { rows?: { keys?: string[]; clicks?: number; impressions?: number; ctr?: number; position?: number }[] }): ScRow[] {
  return (r.rows ?? []).filter(x => x.keys && x.keys.length >= 2).map(x => ({
    query: String(x.keys![0]).toLowerCase(), page: String(x.keys![1]),
    clicks: x.clicks ?? 0, impressions: x.impressions ?? 0, ctr: x.ctr ?? 0, position: x.position ?? 0,
  }));
}

/** One keyword's week: best page, impressions-weighted average position, and totals. */
export function keywordWeek(term: string, rows: ScRow[]): { position: number | null; clicks: number; impressions: number; page: string | null } {
  const mine = rows.filter(r => r.query === term);
  const impressions = mine.reduce((n, r) => n + r.impressions, 0);
  if (!mine.length || !impressions) return { position: null, clicks: mine.reduce((n, r) => n + r.clicks, 0), impressions, page: null };
  const position = Math.round((mine.reduce((n, r) => n + r.position * r.impressions, 0) / impressions) * 10) / 10;
  const best = [...mine].sort((a, b) => b.impressions - a.impressions)[0];
  return { position, clicks: mine.reduce((n, r) => n + r.clicks, 0), impressions, page: best.page };
}

/** Change in position, where up the page (a smaller number) is better: "▲ 3.2" / "▼ 1.0" / "new" / "". */
export function moved(now: number | null, before: number | null): string {
  if (now == null) return before == null ? "" : "dropped out";
  if (before == null) return "new";
  const d = Math.round((before - now) * 10) / 10;
  return d === 0 ? "same" : d > 0 ? `▲ ${d}` : `▼ ${Math.abs(d)}`;
}

// ── To-dos the figures suggest ────────────────────────────────────────────────────────────────
export type Suggestion = { key: string; page: string | null; keyword: string | null; issue: string; fix: string };

/**
 * Rules (each makes one to-do, once):
 *  - a tracked keyword on page 2 (positions 11–20): improve its page to reach page 1
 *  - a tracked keyword just off the top 3 (4–10) with clicks well under what that spot usually gets
 *  - a tracked keyword with no page showing at all: needs a page about it
 *  - any page with lots of views in Google (200+) but under 1% clicking: rewrite its title and description
 */
export function suggest(o: { keywords: { term: string; position: number | null; impressions: number; clicks: number; page: string | null; targetPage: string | null }[]; pages: { page: string; impressions: number; clicks: number }[] }): Suggestion[] {
  const out: Suggestion[] = [];
  for (const k of o.keywords) {
    if (k.position == null) {
      out.push({ key: `nopage:${k.term}`, page: k.targetPage, keyword: k.term, issue: `Nothing of ours shows in Google for "${k.term}"`, fix: k.targetPage ? `Make ${k.targetPage} clearly about "${k.term}": use it in the title, the first heading and the opening paragraph.` : `Write a page about "${k.term}", or add a section to the closest existing page.` });
    } else if (k.position > 10 && k.position <= 20) {
      out.push({ key: `page2:${k.term}`, page: k.page, keyword: k.term, issue: `"${k.term}" is on Google's page 2 (position ${k.position})`, fix: `Strengthen ${k.page ?? "its page"}: more on "${k.term}", a recent example or case study, and links to it from other pages.` });
    } else if (k.position > 3 && k.position <= 10 && k.impressions >= 50 && k.clicks / k.impressions < 0.02) {
      out.push({ key: `ctr:${k.term}`, page: k.page, keyword: k.term, issue: `"${k.term}" is on page 1 (position ${k.position}) but few people click (${k.clicks} of ${k.impressions})`, fix: `Rewrite the title and description of ${k.page ?? "its page"} so "${k.term}" and what we offer show up front.` });
    }
  }
  for (const p of o.pages) {
    if (p.impressions >= 200 && p.clicks / p.impressions < 0.01) {
      out.push({ key: `lowctr:${p.page}`, page: p.page, keyword: null, issue: `${p.page} is seen ${p.impressions} times in Google but clicked ${p.clicks}`, fix: "Rewrite its title and meta description: say plainly what the page offers and who it's for." });
    }
  }
  return out;
}

/** Each page's totals for the week (all queries). */
export function pageTotals(rows: ScRow[]): { page: string; impressions: number; clicks: number }[] {
  const m = new Map<string, { page: string; impressions: number; clicks: number }>();
  for (const r of rows) { const x = m.get(r.page) ?? { page: r.page, impressions: 0, clicks: 0 }; x.impressions += r.impressions; x.clicks += r.clicks; m.set(r.page, x); }
  return [...m.values()].sort((a, b) => b.impressions - a.impressions);
}
