// Tender feeds, server side (4 Dec 2026): read new notices from Find a Tender and Contracts Finder
// (public OCDS APIs, no sign-in), keep the ones that match our CPV codes or keywords as "New
// matches" on the pipeline. Runs with the daily job and from "Check now". Each source runs on its
// own: if one doesn't answer, the other still runs, and the next run picks up from the last good one.
// Find a Tender is slow (about a minute for 20 notices, 4 Dec 2026), so each source is read in
// 12-hour chunks with up to 2 minutes for each request, and progress is saved after every chunk.
import { prisma } from "@/lib/prisma";
import { safeJson } from "@/lib/parse";
import { DEFAULT_FEED_SETTINGS, matchReason, noticeFrom, type FeedSettings, type FeedSource } from "@/lib/tenderFeedsCore";

const SETTINGS_KEY = "tenderFeeds";
// v2 (5 Dec 2026): a fresh start, so the first check after the Find a Tender fix re-reads the last 7 days
const STATUS_KEY = "tenderFeedsStatus2";

const SOURCES: { key: FeedSource; label: string; host: string; url: (from: string, to: string) => string }[] = [
  { key: "find_a_tender", label: "Find a Tender", host: "www.find-tender.service.gov.uk",
    // No stages filter here: Find a Tender's "stages=tender" drops most open notices (5 Dec 2026: 22 of
    // 315 in two days, missing event tenders). noticeFrom keeps tender and planning notices itself.
    url: (from, to) => `https://www.find-tender.service.gov.uk/api/1.0/ocdsReleasePackages?updatedFrom=${from}&updatedTo=${to}&limit=100` },
  { key: "contracts_finder", label: "Contracts Finder", host: "www.contractsfinder.service.gov.uk",
    url: (from, to) => `https://www.contractsfinder.service.gov.uk/Published/Notices/OCDS/Search?publishedFrom=${from}&publishedTo=${to}&stages=tender&limit=100` },
];
export const SOURCE_LABEL: Record<string, string> = Object.fromEntries(SOURCES.map(s => [s.key, s.label]));

export type FeedStatus = Record<string, { lastGood: string | null; lastTried: string; ok: boolean; found: number; added: number; error?: string }>;

export async function feedSettings(): Promise<FeedSettings> {
  const row = await prisma.setting.findUnique({ where: { key: SETTINGS_KEY } });
  const s = safeJson<Partial<FeedSettings>>(row?.value ?? null, {});
  return { cpv: Array.isArray(s.cpv) ? s.cpv : DEFAULT_FEED_SETTINGS.cpv, keywords: Array.isArray(s.keywords) ? s.keywords : DEFAULT_FEED_SETTINGS.keywords };
}
export async function saveFeedSettings(s: FeedSettings) {
  await prisma.setting.upsert({ where: { key: SETTINGS_KEY }, create: { key: SETTINGS_KEY, value: JSON.stringify(s) }, update: { value: JSON.stringify(s) } });
}
export async function feedStatus(): Promise<FeedStatus> {
  const row = await prisma.setting.findUnique({ where: { key: STATUS_KEY } });
  return safeJson<FeedStatus>(row?.value ?? null, {});
}

// "2026-12-04T09:00:00" (the APIs want no milliseconds or zone)
const stamp = (d: Date) => d.toISOString().slice(0, 19);

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "PSG-Hub-tender-feed" }, signal: AbortSignal.timeout(120_000), cache: "no-store" });
  if (!res.ok) throw new Error(`answered ${res.status}`);
  return res.json();
}

// One check at a time on this server (the daily job and Check now share it)
let running: Promise<FeedStatus> | null = null;
export const feedsRunning = () => running !== null;
/** Start a check unless one is already going; resolves when it's done. */
export function startFeeds(now = new Date()): Promise<FeedStatus> {
  if (!running) running = checkFeeds(now).finally(() => { running = null; });
  return running;
}
/** Check both feeds (waits for the result). */
export const runFeeds = (now = new Date()) => startFeeds(now);

/** Check both feeds for notices since the last good run (at most the last 7 days). */
async function checkFeeds(now = new Date()): Promise<FeedStatus> {
  const settings = await feedSettings();
  const status = await feedStatus();
  for (const src of SOURCES) {
    const prev = status[src.key];
    const since = prev?.lastGood ? new Date(Math.max(new Date(prev.lastGood).getTime() - 3600e3, now.getTime() - 7 * 86400e3)) : new Date(now.getTime() - 7 * 86400e3);
    let found = 0, added = 0, done = since;
    const save = () => prisma.setting.upsert({ where: { key: STATUS_KEY }, create: { key: STATUS_KEY, value: JSON.stringify(status) }, update: { value: JSON.stringify(status) } });
    try {
      while (done.getTime() < now.getTime()) {
        const end = new Date(Math.min(done.getTime() + CHUNK, now.getTime()));
        let url: string | null = src.url(stamp(done), stamp(end));
        for (let page = 0; url && page < 40; page++) {
          const pkg = (await getJson(url)) as { releases?: unknown[]; links?: { next?: string } };
          for (const rel of pkg.releases ?? []) {
            const n = noticeFrom(src.key, rel);
            if (!n) continue;
            found++;
            if (await keep(n, matchReason(n, settings, now))) added++;
          }
          // Only follow "next" links on the same service
          const next: string | undefined = pkg.links?.next;
          url = next && new URL(next).host === src.host ? next : null;
        }
        done = end;
        status[src.key] = { lastGood: done.toISOString(), lastTried: now.toISOString(), ok: true, found, added };
        await save();
      }
      status[src.key] = { lastGood: now.toISOString(), lastTried: now.toISOString(), ok: true, found, added };
    } catch (e) {
      const msg = e instanceof Error ? (e.name === "TimeoutError" ? "didn't answer in time" : e.message) : "failed";
      console.error(`[tender-feeds] ${src.label}: ${msg}`);
      // Chunks already read count: the next run starts from the last one that finished
      status[src.key] = { lastGood: done > since ? done.toISOString() : prev?.lastGood ?? null, lastTried: now.toISOString(), ok: false, found, added, error: msg.slice(0, 200) };
    }
    await save();
  }
  return status;
}

const CHUNK = 12 * 3600e3;

/** Keep a matching notice as a new match (once). True if it's new. */
async function keep(n: NonNullable<ReturnType<typeof noticeFrom>>, why: string | null): Promise<boolean> {
  if (!why) return false;
  // Contracts Finder repeats many Find a Tender notices: skip one we already have by title and buyer
  const dup = await prisma.tenderMatch.findFirst({ where: { title: n.title, buyer: n.buyer, NOT: { source: n.source, externalId: n.externalId } }, select: { id: true } });
  if (dup) return false;
  const existing = await prisma.tenderMatch.findUnique({ where: { source_externalId: { source: n.source, externalId: n.externalId } }, select: { id: true, status: true } });
  const data = { title: n.title, buyer: n.buyer, description: n.description, value: n.value, closesAt: n.closesAt, noticeUrl: n.noticeUrl, cpv: n.cpv.join(", ") || null, matchedOn: why, publishedAt: n.publishedAt };
  if (existing) { if (existing.status === "new") await prisma.tenderMatch.update({ where: { id: existing.id }, data }); return false; }
  await prisma.tenderMatch.create({ data: { source: n.source, externalId: n.externalId, ...data } });
  return true;
}


/** New matches waiting for a decision, soonest closing first (closed ones drop off). */
export async function newMatches(now = new Date()) {
  return prisma.tenderMatch.findMany({
    where: { status: "new", OR: [{ closesAt: null }, { closesAt: { gt: now } }] },
    orderBy: [{ closesAt: "asc" }, { id: "desc" }],
    take: 100,
  });
}
