// Marketing › Overview (6 Dec 2026): this week's schedule (Mon–Sun), post counts by status and each
// brand's channels, and the 30-day tiles (reach, posts, leads, Google position). Ad spend arrives in 2f.
import { NextResponse } from "next/server";
import { addDays, ukYmd } from "@/lib/marketingReportsCore";
import { averagePosition } from "@/lib/marketingSeo";
import { prisma } from "@/lib/prisma";
import { brandWhere, marketingUser, postWhere, sharedChannels } from "@/lib/marketing";
import { weekStart } from "@/lib/marketingCore";
import { POST_INCLUDE } from "@/lib/marketingPosts";
import { fromAds } from "@/lib/marketingAdsCore";

export const dynamic = "force-dynamic";

export async function GET() {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const from = weekStart(new Date());
  const to = new Date(from); to.setDate(to.getDate() + 7);
  const [week, counts, brands, problems] = await Promise.all([
    prisma.marketingPost.findMany({ where: { ...postWhere(m), scheduledAt: { gte: from, lt: to }, status: { not: "cancelled" } }, orderBy: { scheduledAt: "asc" }, include: POST_INCLUDE }),
    prisma.marketingPost.groupBy({ by: ["status"], where: postWhere(m), _count: { _all: true } }),
    prisma.marketingBrand.findMany({ where: { ...brandWhere(m), active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, color: true, channels: { select: { platform: true, status: true } }, accountsFrom: { select: { channels: { select: { platform: true, status: true } } } } } }),
    // Direct posting (stage 1e): posts that failed, and approved ones held back (with the reason)
    prisma.marketingPost.findMany({ where: { ...postWhere(m), OR: [{ status: "failed" }, { status: "scheduled", lastError: { not: null }, scheduledAt: { lte: new Date() } }] }, orderBy: { scheduledAt: "asc" }, take: 20, select: { id: true, title: true, channel: true, status: true, lastError: true, scheduledAt: true, brand: { select: { name: true, color: true } } } }),
  ]);
  // Stage 2a: the last 30 days against the 30 before, from the channels' daily figures and the posts sent
  const today = ukYmd(new Date());
  const from30 = addDays(today, -30), from60 = addDays(today, -60);
  const seen = brands.map(b => b.id);
  const seenLeads = m.limit === null ? {} : { brand: brandWhere(m) };
  const [metrics, posted30, posted60, leads30, leads60, spend, sales30] = await Promise.all([
    prisma.marketingMetric.findMany({ where: { brandId: { in: seen }, day: { gte: from60, lt: today } }, select: { day: true, reach: true, engagement: true, clicks: true } }),
    prisma.marketingPost.count({ where: { ...postWhere(m), status: "posted", publishedAt: { gte: new Date(`${from30}T00:00:00Z`) } } }),
    prisma.marketingPost.count({ where: { ...postWhere(m), status: "posted", publishedAt: { gte: new Date(`${from60}T00:00:00Z`), lt: new Date(`${from30}T00:00:00Z`) } } }),
    prisma.marketingLead.count({ where: { ...seenLeads, createdAt: { gte: new Date(`${from30}T00:00:00Z`) } } }),
    prisma.marketingLead.count({ where: { ...seenLeads, createdAt: { gte: new Date(`${from60}T00:00:00Z`), lt: new Date(`${from30}T00:00:00Z`) } } }),
    prisma.marketingAdSpend.findMany({ where: { brandId: { in: seen }, day: { gte: from60, lt: today } }, select: { day: true, cost: true } }),
    prisma.marketingSale.findMany({ where: { brandId: { in: seen }, day: { gte: from30 } }, select: { total: true, adId: true, source: true, medium: true } }),
  ]);
  const sum = (k: "reach" | "engagement" | "clicks", recent: boolean) => metrics.filter(x => (recent ? x.day >= from30 : x.day < from30)).reduce((n, x) => n + x[k], 0);
  const tiles = {
    hasMetrics: metrics.some(x => x.day >= from30),
    reach: [sum("reach", true), sum("reach", false)], engagement: [sum("engagement", true), sum("engagement", false)], clicks: [sum("clicks", true), sum("clicks", false)],
    posted: [posted30, posted60],
    leads: [leads30, leads60],
    adSales: sales30.length ? Math.round(sales30.filter(fromAds).reduce((n, s) => n + s.total, 0)) : null,
    adSpend: spend.length ? [spend.filter(x => x.day >= from30).reduce((n, x) => n + x.cost, 0), spend.filter(x => x.day < from30).reduce((n, x) => n + x.cost, 0)].map(n => Math.round(n)) : null,
    position: await averagePosition(seen),
  };
  return NextResponse.json({
    tiles,
    weekStart: from.toISOString(),
    week,
    counts: Object.fromEntries(counts.map(c => [c.status, c._count._all])),
    brands: brands.map(b => ({ id: b.id, name: b.name, color: b.color, channels: sharedChannels(b) })),
    problems,
  });
}
