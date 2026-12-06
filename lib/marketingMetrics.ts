// Marketing stage 2a (6 Dec 2026): pull each connected channel's figures for a day (reach,
// engagement, clicks) from LinkedIn and Meta into MarketingMetric. Run by the daily job for
// yesterday and the day before (platforms settle late). Nothing happens for channels that aren't
// connected. A platform that refuses is noted on the channel and the others carry on.
import { prisma } from "@/lib/prisma";
import { openToken } from "@/lib/marketingPostingCore";
import { graph, json, liHeaders, liveLinkedInToken } from "@/lib/marketingPosting";
import { addDays, ukYmd } from "@/lib/marketingReportsCore";

type Figures = { reach: number; engagement: number; clicks: number };
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
/** Midnight UK at the start of a day, as a real instant. */
function ukMidnight(ymd: string): Date {
  for (const off of [0, -1]) {
    const t = new Date(`${ymd}T00:00:00Z`); t.setUTCHours(off);
    if (ukYmd(t) === ymd && ukYmd(new Date(t.getTime() - 1)) !== ymd) return t;
  }
  return new Date(`${ymd}T00:00:00Z`);
}

async function linkedin(ch: Ch, day: string): Promise<Figures> {
  const token = await liveLinkedInToken(ch);
  const start = ukMidnight(day).getTime(), end = ukMidnight(addDays(day, 1)).getTime();
  const url = `https://api.linkedin.com/rest/organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=${encodeURIComponent(`urn:li:organization:${ch.accountId}`)}&timeIntervals=(timeRange:(start:${start},end:${end}),timeGranularityType:DAY)`;
  const r = await json(await fetch(url, { headers: liHeaders(token) }));
  const s = (r.elements?.[0]?.totalShareStatistics ?? {}) as Record<string, unknown>;
  return { reach: num(s.uniqueImpressionsCount), engagement: num(s.likeCount) + num(s.commentCount) + num(s.shareCount), clicks: num(s.clickCount) };
}

async function meta(ch: Ch, day: string): Promise<Figures> {
  const token = openToken(ch.tokenEnc);
  if (!token) throw new Error("Not connected");
  const since = Math.floor(ukMidnight(day).getTime() / 1000), until = Math.floor(ukMidnight(addDays(day, 1)).getTime() / 1000);
  const q = (metric: string, extra = "") => `${graph()}/${ch.accountId}/insights?metric=${metric}&period=day&since=${since}&until=${until}${extra}&access_token=${encodeURIComponent(token)}`;
  const val = (r: { data?: { name: string; values?: { value: unknown }[]; total_value?: { value: unknown } }[] }, name: string) => {
    const m = r.data?.find(x => x.name === name);
    return num(m?.total_value?.value ?? m?.values?.[0]?.value);
  };
  if (ch.platform === "facebook") {
    const r = await json(await fetch(q("page_impressions_unique,page_post_engagements")));
    return { reach: val(r, "page_impressions_unique"), engagement: val(r, "page_post_engagements"), clicks: 0 };
  }
  const reach = await json(await fetch(q("reach")));
  const eng = await json(await fetch(q("total_interactions,website_clicks", "&metric_type=total_value")));
  return { reach: val(reach, "reach"), engagement: val(eng, "total_interactions"), clicks: val(eng, "website_clicks") };
}

type Ch = { id: number; brandId: number; platform: string; accountId: string | null; tokenEnc: string | null; refreshEnc: string | null; tokenExpiresAt: Date | null };

/** Pull one day's figures for every connected channel. Returns how many were saved and which failed. */
export async function pullMetrics(day: string): Promise<{ saved: number; failed: string[] }> {
  const channels: Ch[] = await prisma.marketingChannel.findMany({
    where: { status: "connected", platform: { in: ["linkedin", "facebook", "instagram"] }, accountId: { not: null }, tokenEnc: { not: null } },
    select: { id: true, brandId: true, platform: true, accountId: true, tokenEnc: true, refreshEnc: true, tokenExpiresAt: true },
  });
  const out = { saved: 0, failed: [] as string[] };
  for (const ch of channels) {
    try {
      const f = ch.platform === "linkedin" ? await linkedin(ch, day) : await meta(ch, day);
      await prisma.marketingMetric.upsert({ where: { brandId_channel_day: { brandId: ch.brandId, channel: ch.platform, day } }, create: { brandId: ch.brandId, channel: ch.platform, day, ...f }, update: f });
      out.saved++;
    } catch (e) {
      out.failed.push(`${ch.platform}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return out;
}

/** The daily job: yesterday and the day before (figures settle a day late). */
export async function pullRecentMetrics(now = new Date()) {
  const today = ukYmd(now);
  const a = await pullMetrics(addDays(today, -1));
  const b = await pullMetrics(addDays(today, -2));
  return { saved: a.saved + b.saved, failed: [...a.failed, ...b.failed] };
}
