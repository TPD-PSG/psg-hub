// Results by post (14 Dec 2026): each post sent from the Hub to LinkedIn, Facebook or Instagram has
// its own figures pulled daily for 30 days after posting. Typed-in figures are left alone. Run by the
// daily job on the live server only. Reading the answers: lib/marketingResultsCore.ts.
import { prisma } from "@/lib/prisma";
import { openToken, connectionBrand } from "@/lib/marketingPostingCore";
import { graph, json, liHeaders, liveLinkedInToken } from "@/lib/marketingPosting";
import { facebookFigures, instagramFigures, linkedinFigures } from "@/lib/marketingResultsCore";

const CHANNEL_SELECT = { id: true, status: true, accountId: true, tokenEnc: true, refreshEnc: true, tokenExpiresAt: true } as const;

async function figuresFor(channel: string, externalId: string, ch: { id: number; accountId: string | null; tokenEnc: string | null; refreshEnc: string | null; tokenExpiresAt: Date | null }) {
  if (channel === "linkedin") {
    const token = await liveLinkedInToken(ch);
    const kind = externalId.startsWith("urn:li:ugcPost:") ? "ugcPosts" : "shares";
    const url = `https://api.linkedin.com/rest/organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=${encodeURIComponent(`urn:li:organization:${ch.accountId}`)}&${kind}=List(${encodeURIComponent(externalId)})`;
    return linkedinFigures(await json(await fetch(url, { headers: liHeaders(token) })));
  }
  const token = openToken(ch.tokenEnc);
  if (!token) throw new Error("Not connected");
  const t = `access_token=${encodeURIComponent(token)}`;
  if (channel === "facebook") {
    const ins = await json(await fetch(`${graph()}/${externalId}/insights?metric=post_impressions_unique,post_clicks&${t}`));
    const post = await json(await fetch(`${graph()}/${externalId}?fields=reactions.summary(true).limit(0),comments.summary(true).limit(0),shares&${t}`));
    return facebookFigures(ins, post);
  }
  return instagramFigures(await json(await fetch(`${graph()}/${externalId}/insights?metric=reach,total_interactions&${t}`)));
}

export async function pullPostStats(now = new Date()): Promise<{ saved: number; failed: number }> {
  const posts = await prisma.marketingPost.findMany({
    where: { status: "posted", externalId: { not: null }, channel: { in: ["linkedin", "facebook", "instagram"] }, publishedAt: { gte: new Date(now.getTime() - 30 * 86400e3) }, OR: [{ stat: null }, { stat: { byHand: false } }] },
    select: { id: true, channel: true, externalId: true, brand: { select: { id: true, accountsFromId: true } } },
    take: 300,
  });
  const out = { saved: 0, failed: 0 };
  for (const p of posts) {
    if (!p.brand || !p.channel || !p.externalId) continue;
    try {
      const ch = await prisma.marketingChannel.findUnique({ where: { brandId_platform: { brandId: connectionBrand(p.brand), platform: p.channel } }, select: CHANNEL_SELECT });
      if (!ch || ch.status !== "connected") throw new Error("The channel isn't connected");
      const f = await figuresFor(p.channel, p.externalId, ch);
      await prisma.marketingPostStat.upsert({ where: { postId: p.id }, create: { postId: p.id, ...f, pulledAt: now }, update: { ...f, pulledAt: now, lastError: null } });
      out.saved++;
    } catch (e) {
      out.failed++;
      const why = (e instanceof Error ? e.message : String(e)).slice(0, 300);
      await prisma.marketingPostStat.upsert({ where: { postId: p.id }, create: { postId: p.id, lastError: why }, update: { lastError: why } }).catch(() => null);
    }
  }
  return out;
}
