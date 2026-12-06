// Marketing › Ads (stage 2f, 6 Dec 2026). GET: each brand this person can see, with this month's
// Google Ads spend against its cap, the last three months against Google's invoices in the Hub (Sage),
// its Google Ads settings, and its ads with their last 30 days. POST: draft an ad.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { approvesBrand, brandWhere, marketingUser, seesBrand } from "@/lib/marketing";
import { adInput, totals } from "@/lib/marketingAdsCore";
import { AD_SELECT, adData, adOut, adsReady, spendFor } from "@/lib/marketingAds";
import { shopReady } from "@/lib/marketingShop";
import { fromAds } from "@/lib/marketingAdsCore";
import { ukMonth } from "@/lib/marketing";
import { addDays, ukYmd } from "@/lib/marketingReportsCore";

export const dynamic = "force-dynamic";

export async function GET() {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const since = addDays(ukYmd(new Date()), -30);
  const [brands, google, campaigns] = await Promise.all([
    prisma.marketingBrand.findMany({
      where: { ...brandWhere(m), active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, color: true, adsCustomerId: true, adsSupplierId: true, adsBilling: true, adsLastRunAt: true, adsLastError: true, shopDomain: true, shopLastRunAt: true, shopLastError: true },
    }),
    prisma.marketingGoogle.findUnique({ where: { id: 1 }, select: { refreshEnc: true, adsAllowed: true } }),
    prisma.marketingCampaign.findMany({ where: { endDate: { gte: since } }, orderBy: { startDate: "desc" }, take: 50, select: { id: true, name: true } }),
  ]);
  const ids = brands.map(b => b.id);
  const month = ukMonth();
  const [ads, spend, suppliers, sales] = await Promise.all([
    prisma.marketingAd.findMany({ where: { brandId: { in: ids }, status: { not: "ended" } }, orderBy: { createdAt: "desc" }, take: 200, select: { ...AD_SELECT, days: { where: { day: { gte: since } }, select: { day: true, cost: true, clicks: true, impressions: true, conversions: true } } } }),
    spendFor(ids),
    m.admin ? prisma.supplier.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }) : Promise.resolve([]),
    prisma.marketingSale.findMany({ where: { brandId: { in: ids }, day: { gte: [since, `${month}-01`].sort()[0] } }, select: { brandId: true, day: true, total: true, adId: true, source: true, medium: true } }),
  ]);
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const salesOf = (brandId: number) => {
    const mine = sales.filter(s => s.brandId === brandId && s.day.startsWith(month));
    return { orders: mine.length, total: r2(mine.reduce((n, s) => n + s.total, 0)), fromAds: r2(mine.filter(fromAds).reduce((n, s) => n + s.total, 0)) };
  };
  const approves: Record<number, boolean> = {};
  for (const b of brands) approves[b.id] = await approvesBrand(m, b.id);
  return NextResponse.json({
    admin: m.admin,
    google: { ready: adsReady(), connected: !!google?.refreshEnc, adsAllowed: !!google?.adsAllowed }, shopReady: shopReady(),
    brands: brands.map(b => ({ ...b, approves: approves[b.id], supplier: suppliers.find(s => s.id === b.adsSupplierId)?.name ?? null, ...spend[b.id], sales: b.shopDomain ? salesOf(b.id) : null })),
    ads: ads.map(({ days, ...a }) => ({ ...adOut(a), last30: { ...totals(days), sales: r2(sales.filter(s => s.adId === a.id && s.day >= since).reduce((n, s) => n + s.total, 0)) } })),
    campaigns, suppliers,
  });
}

export async function POST(req: Request) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const b = await req.json().catch(() => ({}));
  const brandId = Number(b.brandId);
  if (!Number.isInteger(brandId) || !(await seesBrand(m, brandId)) || !(await prisma.marketingBrand.findUnique({ where: { id: brandId }, select: { id: true } }))) return NextResponse.json({ error: "Choose one of your brands" }, { status: 400 });
  const r = adInput(b);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  if (r.ad.campaignId && !(await prisma.marketingCampaign.findUnique({ where: { id: r.ad.campaignId }, select: { id: true } }))) r.ad.campaignId = null;
  const ad = await prisma.marketingAd.create({ data: { ...adData(r.ad), brandId, createdById: m.userId }, select: AD_SELECT });
  return NextResponse.json(adOut(ad), { status: 201 });
}
