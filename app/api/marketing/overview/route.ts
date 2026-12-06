// Marketing › Overview (6 Dec 2026): this week's schedule (Mon–Sun), post counts by status and each
// brand's channels. Reach, leads, ad spend and Google positions arrive in phase 2.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { brandWhere, marketingUser, postWhere, sharedChannels } from "@/lib/marketing";
import { weekStart } from "@/lib/marketingCore";
import { POST_INCLUDE } from "@/lib/marketingPosts";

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
  return NextResponse.json({
    weekStart: from.toISOString(),
    week,
    counts: Object.fromEntries(counts.map(c => [c.status, c._count._all])),
    brands: brands.map(b => ({ id: b.id, name: b.name, color: b.color, channels: sharedChannels(b) })),
    problems,
  });
}
