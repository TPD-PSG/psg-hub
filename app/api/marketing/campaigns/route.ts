// Marketing › Campaigns (stage 2d, 6 Dec 2026). GET ?month=YYYY-MM: the campaigns running in that
// month that this person can see, each with how many of its posts are at each status, plus the
// brands and channels for the form. POST { name, goal, startDate, endDate, brandIds, channels, notes }
// plans one (anyone in Marketing).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { brandWhere, marketingUser } from "@/lib/marketing";
import { campaignInput, monthSpan } from "@/lib/marketingCampaignCore";
import { asCampaign, CAMPAIGN_CHANNELS, seesCampaign, visibleBrandIds } from "@/lib/marketingCampaigns";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const month = req.nextUrl.searchParams.get("month") ?? "";
  const span = monthSpan(month);
  if (!span) return NextResponse.json({ error: "Which month? (YYYY-MM)" }, { status: 400 });
  const seen = await visibleBrandIds(m);
  const [rows, brands] = await Promise.all([
    prisma.marketingCampaign.findMany({
      where: { startDate: { lte: span.last }, endDate: { gte: span.first } }, orderBy: [{ startDate: "asc" }, { id: "asc" }],
      select: { id: true, name: true, goal: true, startDate: true, endDate: true, brandIds: true, channels: true, notes: true, createdById: true },
    }),
    prisma.marketingBrand.findMany({ where: { ...brandWhere(m), active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, color: true } }),
  ]);
  const campaigns = rows.map(asCampaign).filter(c => seesCampaign(seen, c.brandIds));
  const counts = campaigns.length
    ? await prisma.marketingPost.groupBy({ by: ["campaignId", "status"], where: { campaignId: { in: campaigns.map(c => c.id) } }, _count: { _all: true } })
    : [];
  return NextResponse.json({
    admin: m.admin,
    userId: m.userId,
    month, days: span.days,
    campaigns: campaigns.map(c => ({ ...c, posts: Object.fromEntries(counts.filter(x => x.campaignId === c.id).map(x => [x.status, x._count._all])) })),
    brands,
    channels: CAMPAIGN_CHANNELS,
  });
}

export async function POST(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const d = campaignInput(await req.json().catch(() => ({})), CAMPAIGN_CHANNELS);
  if ("error" in d) return NextResponse.json({ error: d.error }, { status: 400 });
  const seen = await visibleBrandIds(m);
  const real = await prisma.marketingBrand.count({ where: { id: { in: d.data.brandIds } } });
  if (real !== d.data.brandIds.length || (seen && d.data.brandIds.some(id => !seen.has(id)))) return NextResponse.json({ error: "Pick brands from the list" }, { status: 400 });
  const c = await prisma.marketingCampaign.create({ data: { ...d.data, brandIds: JSON.stringify(d.data.brandIds), channels: JSON.stringify(d.data.channels), createdById: m.userId } });
  return NextResponse.json(asCampaign(c), { status: 201 });
}
