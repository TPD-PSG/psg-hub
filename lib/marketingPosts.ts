// Checks a marketing post form before it's saved (6 Dec 2026). Each post is one brand on one
// channel. People can only set Draft or Cancelled by hand: Approved, Scheduled and Posted come from
// an approved batch, so nothing goes out without approval.
import { prisma } from "@/lib/prisma";
import { toDate } from "@/lib/parse";
import { HAND_STATUSES, POST_CHANNELS } from "@/lib/marketingCore";
import { seesBrand, type MarketingUser } from "@/lib/marketing";
import { unclearedAssets } from "@/lib/marketingAssets";

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) || null : null);

export const POST_INCLUDE = {
  production: { select: { id: true, name: true } },
  createdByUser: { select: { id: true, name: true, avatarUrl: true } },
  brand: { select: { id: true, name: true, color: true } },
  campaign: { select: { id: true, name: true } },
  assets: { select: { asset: { select: { id: true, title: true, rights: true, fileMime: true, needsCredit: true, creditLine: true } } } },
} as const;

export async function postData(m: MarketingUser, body: Record<string, unknown>, creating: boolean, current?: { status: string; channel: string | null }) {
  const data: Record<string, unknown> = {};
  if (creating || "title" in body) {
    const title = text(body.title, 200);
    if (!title) return { error: "Give the post a title" };
    data.title = title;
  }
  if (creating || "brandId" in body) {
    const brandId = Number(body.brandId);
    if (!Number.isInteger(brandId) || brandId <= 0) return { error: "Pick which brand it's for" };
    if (!(await seesBrand(m, brandId)) || !(await prisma.marketingBrand.findUnique({ where: { id: brandId }, select: { id: true } }))) return { error: "Pick which brand it's for" };
    data.brandId = brandId;
  }
  if (creating || "channel" in body) {
    const ch = text(body.channel, 30);
    // An old post may keep its old channel (e.g. Twitter); new choices must be a current channel
    if (ch && !POST_CHANNELS.some(c => c.key === ch) && ch !== current?.channel) return { error: "Pick a channel" };
    if (!ch && creating) return { error: "Pick a channel" };
    data.channel = ch;
  }
  if ("status" in body && body.status !== undefined) {
    const s = String(body.status);
    if (current?.status !== s) {
      if (!HAND_STATUSES.includes(s)) return { error: "Posts are approved and scheduled through the weekly batch" };
      if (current && ["posted"].includes(current.status)) return { error: "This has already been posted" };
    }
    data.status = s;
  }
  if ("caption" in body) data.caption = text(body.caption, 5000);
  if ("scheduledAt" in body) data.scheduledAt = toDate(body.scheduledAt) ?? null;
  if ("productionId" in body) data.productionId = body.productionId ? Number(body.productionId) : null;
  if ("imageUrl" in body) data.imageUrl = text(body.imageUrl, 1000);
  if ("link" in body) data.link = text(body.link, 1000);
  if ("tags" in body) data.tags = text(body.tags, 500);
  if ("notes" in body) data.notes = text(body.notes, 4000);
  // Campaign planner (stage 2d): the campaign it's part of, if any
  if ("campaignId" in body) {
    const cid = body.campaignId ? Number(body.campaignId) : null;
    if (cid !== null && (!Number.isInteger(cid) || !(await prisma.marketingCampaign.findUnique({ where: { id: cid }, select: { id: true } })))) return { error: "That campaign isn't there any more" };
    data.campaignId = cid;
  }
  // Pictures and video: only "cleared" assets can go on a post (build pack rule, checked here)
  let assetIds: number[] | undefined;
  if (Array.isArray(body.assetIds)) {
    assetIds = [...new Set((body.assetIds as unknown[]).map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, 10);
    const bad = await unclearedAssets(assetIds);
    if (bad.length) return { error: `Only cleared pictures can go on a post: ${bad.join(", ")} ${bad.length === 1 ? "isn't" : "aren't"}` };
  }
  return { data, assetIds };
}
