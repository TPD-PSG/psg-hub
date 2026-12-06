// Marketing stage 2d (6 Dec 2026): campaigns with the database.
import { prisma } from "@/lib/prisma";
import { readList, type CampaignLike } from "@/lib/marketingCampaignCore";
import type { MarketingUser } from "@/lib/marketing";
import { POST_CHANNELS } from "@/lib/marketingCore";

/** Channels a campaign can be on: every posting channel plus Google Ads. */
export const CAMPAIGN_CHANNELS = [...POST_CHANNELS.map(c => c.key), "google_ads"];

type Row = { id: number; name: string; goal: string | null; startDate: string; endDate: string; brandIds: string; channels: string };
export const asCampaign = <R extends Row>(r: R) => ({ ...r, brandIds: readList<number>(r.brandIds), channels: readList<string>(r.channels) });

/** Campaigns that run on any day from first to last (YYYY-MM-DD). */
export async function campaignsBetween(first: string, last: string): Promise<CampaignLike[]> {
  const rows = await prisma.marketingCampaign.findMany({ where: { startDate: { lte: last }, endDate: { gte: first } }, select: { id: true, name: true, goal: true, startDate: true, endDate: true, brandIds: true, channels: true }, orderBy: [{ startDate: "asc" }, { id: "asc" }] });
  return rows.map(asCampaign);
}

/** The brand ids this person can see (null = all). */
export async function visibleBrandIds(m: MarketingUser): Promise<Set<number> | null> {
  if (m.limit === null) return null;
  return new Set((await prisma.marketingBrand.findMany({ where: { entityId: { in: m.limit } }, select: { id: true } })).map(b => b.id));
}

/** May this person see the campaign? Company-limited people see one with any of their brands on it. */
export const seesCampaign = (seen: Set<number> | null, brandIds: number[]) => seen === null || brandIds.some(id => seen.has(id));
