// Marketing stage 3d-1 (6 Dec 2026): competitor watch, kept free of the database so tests can check
// it. Each week the live server reads each competitor's watched web pages (noting what's new since
// last week) and Google News results for their name, and Claude writes one short summary from only
// those facts. Nothing is posted or sent to anyone outside PSG.

export const MAX_PAGES = 5; // watched pages per competitor
export const PAGE_TEXT_MAX = 20000; // characters of a page's words kept to compare next week

/** A web address the Hub may read: https, a real public host name (no addresses inside networks). */
export function publicUrl(v: unknown): string | null {
  if (typeof v !== "string") return null;
  let u: URL;
  try { u = new URL(v.trim()); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
  const h = u.hostname.toLowerCase();
  if (!h.includes(".") || /^[\d.]+$/.test(h) || h.includes(":") || /(^|\.)(localhost|local|internal|test|example|invalid)$/.test(h)) return null;
  u.hash = "";
  return u.toString();
}

/** A competitor from the page: a name, their website, the pages to watch and the news search words. */
export function competitorInput(b: Record<string, unknown>): { name: string; website: string | null; pages: string[]; newsTerms: string; notes: string | null } | { error: string } {
  const name = typeof b.name === "string" ? b.name.trim().replace(/\s+/g, " ").slice(0, 120) : "";
  if (name.length < 2) return { error: "Give the competitor's name" };
  const website = b.website ? publicUrl(b.website) : null;
  if (b.website && !website) return { error: "Their website must be a full https:// address" };
  const raw = Array.isArray(b.pages) ? b.pages : typeof b.pages === "string" ? b.pages.split(/\s+/) : [];
  const pages: string[] = [];
  for (const p of raw.map(x => String(x).trim()).filter(Boolean)) {
    const u = publicUrl(p);
    if (!u) return { error: `"${p.slice(0, 60)}" isn't a full https:// web address` };
    if (!pages.includes(u)) pages.push(u);
  }
  if (pages.length > MAX_PAGES) return { error: `Watch up to ${MAX_PAGES} pages for each competitor` };
  const newsTerms = (typeof b.newsTerms === "string" && b.newsTerms.trim() ? b.newsTerms.trim() : `"${name}"`).slice(0, 200);
  const notes = typeof b.notes === "string" && b.notes.trim() ? b.notes.trim().slice(0, 1000) : null;
  return { name, website, pages: pages.length ? pages : website ? [website] : [], newsTerms, notes };
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", pound: "£", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…" };
export const decode = (s: string) => s
  .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_m, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);

/** A web page's readable words, one line per block, without menus' scripts and styles. */
export function pageText(html: string): string {
  const body = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template|iframe)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(nav|footer)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article|\/header)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return decode(body).split("\n").map(l => l.replace(/\s+/g, " ").trim()).filter(l => l.length > 2)
    .filter((l, i, a) => a.indexOf(l) === i).join("\n").slice(0, PAGE_TEXT_MAX);
}

/** Lines on the page now that weren't there last time (the first look counts as nothing new). */
export function newLines(before: string | null, now: string, max = 25): string[] {
  if (before === null) return [];
  const had = new Set(before.split("\n"));
  return now.split("\n").filter(l => !had.has(l) && l.length >= 20).slice(0, max);
}

/** Google News search for a competitor, the last week, in UK English. */
export function newsUrl(terms: string): string {
  const q = new URLSearchParams({ q: `${terms} when:7d`, hl: "en-GB", gl: "GB", ceid: "GB:en" });
  return `https://news.google.com/rss/search?${q}`;
}

export type NewsItem = { title: string; link: string; source: string | null; publishedAt: Date | null };

/** The items in a Google News RSS feed. */
export function parseRss(xml: string, max = 15): NewsItem[] {
  const out: NewsItem[] = [];
  const tag = (block: string, t: string) => { const m = new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, "i").exec(block); return m ? decode(m[1].replace(/^<!\[CDATA\[|\]\]>$/g, "")).trim() : null; };
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const title = tag(m[1], "title"), link = tag(m[1], "link");
    if (!title || !link || !/^https:\/\//.test(link)) continue;
    const date = tag(m[1], "pubDate");
    const d = date ? new Date(date) : null;
    const source = tag(m[1], "source");
    out.push({ title: source && title.endsWith(` - ${source}`) ? title.slice(0, -(source.length + 3)) : title, link, source, publishedAt: d && !isNaN(d.getTime()) ? d : null });
    if (out.length >= max) break;
  }
  return out;
}

// ── Claude's weekly summary ─────────────────────────────────────────────────────────────────────
export const SUMMARY_SCHEMA = {
  type: "object",
  properties: {
    overview: { type: "string" },
    competitors: { type: "array", items: { type: "object", properties: { name: { type: "string" }, points: { type: "array", items: { type: "string" } } }, required: ["name", "points"], additionalProperties: false } },
  },
  required: ["overview", "competitors"], additionalProperties: false,
} as const;

export const SUMMARY_SYSTEM = `You write a short weekly competitor summary for Production Solutions Group, a UK theatre production management, workshop and rental company.
Rules:
- Use only the facts you are given (new lines on competitors' web pages, and news headlines). Never add anything from your own knowledge, and never guess at reasons or numbers.
- For each competitor with something new, give 1 to 4 short points in plain British English, saying what changed or what the news says. Skip a competitor with nothing worth noting.
- The overview is 1 to 3 sentences on anything PSG might want to act on, or "A quiet week." if there's nothing.
- No advice on prices, no comments about people, nothing rude.`;

export type CompetitorFacts = { name: string; changes: { url: string; lines: string[] }[]; news: { title: string; source: string | null }[] };

export function summaryPrompt(week: string, facts: CompetitorFacts[]): string {
  const parts = facts.map(f => [
    `## ${f.name}`,
    ...(f.changes.length ? f.changes.map(c => `New on ${c.url}:\n${c.lines.map(l => `- ${l}`).join("\n")}`) : ["No changes on their watched pages."]),
    f.news.length ? `News this week:\n${f.news.map(n => `- ${n.title}${n.source ? ` (${n.source})` : ""}`).join("\n")}` : "No news this week.",
  ].join("\n"));
  return `The week starting ${week}.\n\n${parts.join("\n\n")}\n\nWrite the summary.`;
}

/** Is there anything to summarise? (No Claude call for an empty week.) */
export const anythingNew = (facts: CompetitorFacts[]) => facts.some(f => f.changes.some(c => c.lines.length) || f.news.length);

export type Summary = { overview: string; competitors: { name: string; points: string[] }[] };
export function cleanSummary(x: unknown, names: string[]): Summary | null {
  const v = x as Summary | null;
  if (!v || typeof v.overview !== "string" || !Array.isArray(v.competitors)) return null;
  return {
    overview: v.overview.trim().slice(0, 1000),
    competitors: v.competitors
      .filter(c => c && typeof c.name === "string" && names.includes(c.name) && Array.isArray(c.points))
      .map(c => ({ name: c.name, points: c.points.filter(p => typeof p === "string" && p.trim()).map(p => p.trim().slice(0, 400)).slice(0, 4) }))
      .filter(c => c.points.length),
  };
}

/** A private or local address (round 5 audit, 13 Dec 2026): the name is looked up first, so a web address
 *  that points inside a network is refused, not just names like "localhost". */
export function privateAddress(ip: string): boolean {
  const v4 = ip.replace(/^::ffff:/i, "");
  const m = v4.match(/^(\d+)\.(\d+)\.\d+\.\d+$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  const x = ip.toLowerCase();
  return x === "::" || x === "::1" || /^f[cd]/.test(x) || /^fe[89ab]/.test(x);
}
