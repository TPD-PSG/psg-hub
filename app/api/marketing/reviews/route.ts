// Marketing › Email, Google & reviews: Google reviews (stage 3b). GET ?status=open|replied|skipped|all
// &brandId=: each brand's Google location, its star average and replies waiting, and the reviews.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { approvesBrand, brandWhere, marketingUser } from "@/lib/marketing";
import { googleReady } from "@/lib/marketingSeo";
import { reviewFigures } from "@/lib/marketingGbpCore";
import type { GbpLocation } from "@/lib/marketingGbp";

export const dynamic = "force-dynamic";
const OPEN = ["new", "draft", "approved", "failed"];

export async function GET(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const sp = req.nextUrl.searchParams;
  const status = sp.get("status") ?? "open";
  const brandId = Number(sp.get("brandId")) || null;
  const brands = await prisma.marketingBrand.findMany({
    where: { ...brandWhere(m), active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true, color: true, accountsFromId: true, gbpLocation: true, gbpTitle: true, gbpReviewUrl: true, gbpLastRunAt: true, gbpLastError: true, reviews: { select: { rating: true, status: true } } },
  });
  const ids = brands.map(b => b.id).filter(id => !brandId || id === brandId);
  const reviews = await prisma.marketingReview.findMany({
    where: { brandId: { in: ids }, ...(status === "open" ? { status: { in: OPEN } } : status === "all" ? {} : { status }) },
    orderBy: { reviewedAt: "desc" }, take: 200,
    select: { id: true, brandId: true, reviewer: true, rating: true, comment: true, reviewedAt: true, theirReply: true, replyDraft: true, draftedBy: true, status: true, approvedAt: true, repliedAt: true, lastError: true, approvedBy: { select: { name: true } } },
  });
  const g = await prisma.marketingGoogle.findUnique({ where: { id: 1 }, select: { refreshEnc: true, gbpAllowed: true, gbpLocations: true } });
  let locations: GbpLocation[] = [];
  try { locations = JSON.parse(g?.gbpLocations ?? "[]"); } catch { /* none read yet */ }
  const out = [];
  for (const b of brands) {
    const { reviews: rs, ...rest } = b;
    out.push({ ...rest, figures: reviewFigures(rs), approves: await approvesBrand(m, b.id) });
  }
  return NextResponse.json({
    admin: m.admin, aiReady: !!process.env.ANTHROPIC_API_KEY,
    google: { ready: googleReady(), connected: !!g?.refreshEnc, gbpAllowed: !!g?.gbpAllowed },
    brands: out, reviews, locations: m.admin ? locations : [],
  });
}
