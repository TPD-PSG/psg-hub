// Marketing stage 3d-1 (6 Dec 2026): competitor watch against the web. Once a week (Monday's daily
// job on the live server, catching up to Wednesday, or "Check now"), each competitor's watched pages
// are read and compared with last week's, and Google News is searched for them. Claude then writes
// one short summary from only those facts (a few pence; no call at all in a quiet week), kept on
// Marketing › Competitors, PR & bids, and the report recipients are told.
import { prisma } from "@/lib/prisma";
import { extractJson } from "@/lib/claude";
import { deliver } from "@/lib/notifyPrefs";
import { nextWeekStart } from "@/lib/marketingBotCore";
import { addDays } from "@/lib/marketingReportsCore";
import {
  SUMMARY_SCHEMA, SUMMARY_SYSTEM, anythingNew, cleanSummary, newLines, newsUrl, pageText, parseRss, privateAddress, publicUrl, summaryPrompt,
  type CompetitorFacts,
} from "@/lib/marketingCompetitorCore";

const UA = "Mozilla/5.0 (compatible; PSG-Hub/1.0; +https://hub.production-solutions.group)";

async function hostIsPublic(url: string): Promise<boolean> {
  const { lookup } = await import("node:dns/promises");
  const all = await lookup(new URL(url).hostname, { all: true }).catch(() => []);
  return all.length > 0 && all.every(a => !privateAddress(a.address));
}

/** Read a public page, following up to 3 redirects, each checked again; at most 2 MB, 15 seconds. */
async function readPage(url: string): Promise<string> {
  let at = url;
  for (let hop = 0; hop < 4; hop++) {
    if (!(await hostIsPublic(at))) throw new Error("That address isn't on the public web");
    const r = await fetch(at, { redirect: "manual", headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,application/rss+xml,text/xml" }, signal: AbortSignal.timeout(15000) });
    if (r.status >= 300 && r.status < 400) {
      const next = publicUrl(new URL(r.headers.get("location") ?? "", at).toString());
      if (!next) throw new Error("It redirects somewhere the Hub won't read");
      at = next;
      continue;
    }
    if (!r.ok) throw new Error(`${r.status} ${r.statusText}`.trim());
    const buf = await r.arrayBuffer();
    if (buf.byteLength > 2_000_000) throw new Error("The page is too big");
    return new TextDecoder().decode(buf);
  }
  throw new Error("Too many redirects");
}

export const thisWeek = (now = new Date()) => addDays(nextWeekStart(now), -7);
const pagesOf = (s: string) => { try { const v = JSON.parse(s); return Array.isArray(v) ? v.map(String) : []; } catch { return []; } };

async function reportUsers(): Promise<number[]> {
  const s = await prisma.marketingSettings.findUnique({ where: { id: 1 }, select: { reportUserIds: true } });
  let ids: number[] = [];
  try { ids = (JSON.parse(s?.reportUserIds ?? "[]") as unknown[]).map(Number).filter(Number.isInteger); } catch { /* none */ }
  return ids.length ? ids : (await prisma.user.findMany({ where: { role: "admin" }, select: { id: true } })).map(u => u.id);
}

export type CompetitorRun = { week: string; competitors: number; changes: number; news: number; summarised: boolean; failed: string[] };

/** Read every active competitor and write this week's summary. `summarise: false` reads only. */
export async function runCompetitors(now = new Date(), opts: { summarise?: boolean } = {}): Promise<CompetitorRun> {
  const week = thisWeek(now);
  const out: CompetitorRun = { week, competitors: 0, changes: 0, news: 0, summarised: false, failed: [] };
  const list = await prisma.marketingCompetitor.findMany({ where: { active: true }, orderBy: { name: "asc" } });
  const facts: CompetitorFacts[] = [];
  for (const c of list) {
    out.competitors++;
    const f: CompetitorFacts = { name: c.name, changes: [], news: [] };
    const problems: string[] = [];
    for (const url of pagesOf(c.pages).slice(0, 5)) {
      try {
        const text = pageText(await readPage(url));
        const had = await prisma.marketingCompetitorPage.findUnique({ where: { competitorId_url: { competitorId: c.id, url } } });
        const lines = newLines(had?.text ?? null, text);
        if (lines.length) { f.changes.push({ url, lines }); out.changes++; }
        await prisma.marketingCompetitorPage.upsert({ where: { competitorId_url: { competitorId: c.id, url } }, create: { competitorId: c.id, url, text, checkedAt: now }, update: { text, checkedAt: now } });
      } catch (e) { problems.push(`${url}: ${e instanceof Error ? e.message : e}`); }
    }
    try {
      for (const n of parseRss(await readPage(newsUrl(c.newsTerms)))) {
        const made = await prisma.marketingCompetitorNews.createMany({ data: [{ competitorId: c.id, title: n.title.slice(0, 300), link: n.link.slice(0, 1000), source: n.source?.slice(0, 120) ?? null, publishedAt: n.publishedAt }] }).catch(() => ({ count: 0 }));
        if (made.count) { f.news.push({ title: n.title, source: n.source }); out.news++; }
      }
    } catch (e) { problems.push(`Google News: ${e instanceof Error ? e.message : e}`); }
    await prisma.marketingCompetitor.update({ where: { id: c.id }, data: { lastCheckedAt: now, lastError: problems.length ? problems.join("; ").slice(0, 500) : null } });
    if (problems.length) out.failed.push(`${c.name}: ${problems.join("; ")}`);
    facts.push(f);
  }

  if (opts.summarise === false) return out;
  let summary: string | null = null, error: string | null = null;
  if (anythingNew(facts) && process.env.ANTHROPIC_API_KEY) {
    try {
      const x = await extractJson<unknown>({ model: "claude-sonnet-5-5", system: SUMMARY_SYSTEM, content: [{ type: "text", text: summaryPrompt(week, facts) }], schema: SUMMARY_SCHEMA as unknown as Record<string, unknown>, effort: "low", maxTokens: 3000, feature: "marketing-competitors" });
      const s = cleanSummary(x, facts.map(f => f.name));
      if (s) { summary = JSON.stringify(s); out.summarised = true; } else error = "Claude's summary couldn't be read";
    } catch (e) { error = e instanceof Error ? e.message : String(e); }
  } else if (anythingNew(facts)) error = "Claude isn't set up on the server, so there's no summary: the changes and news are listed below";
  else summary = JSON.stringify({ overview: "A quiet week.", competitors: [] });
  const data = { facts: JSON.stringify(facts), summary, error, builtAt: now };
  await prisma.marketingCompetitorWeek.upsert({ where: { weekStart: week }, create: { weekStart: week, ...data }, update: data });

  const users = await reportUsers();
  await deliver(users.map(userId => ({ userId, kind: "marketing_competitors" as const, link: "/marketing?tab=pr", title: `Competitor watch for the week of ${week}`, body: out.summarised ? "This week's summary is ready." : "Nothing much new this week." }))).catch(e => console.error("[competitor alert]", e instanceof Error ? e.message : e));
  return out;
}

export const COMPETITOR_SELECT = { id: true, name: true, website: true, pages: true, newsTerms: true, notes: true, active: true, lastCheckedAt: true, lastError: true } as const;
