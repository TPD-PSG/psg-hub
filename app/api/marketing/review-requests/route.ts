// Marketing › Email, Google & reviews: review requests (stage 3c). GET ?status=draft|sent|skipped|all:
// the requests, and each brand's review link. POST (admins): "Look now" for work just finished,
// instead of waiting for the daily job.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { approvesBrand, brandWhere, marketingUser } from "@/lib/marketing";
import { findRequests, reviewLinkFor } from "@/lib/marketingReviewRequests";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const status = req.nextUrl.searchParams.get("status") ?? "draft";
  const brands = await prisma.marketingBrand.findMany({ where: { ...brandWhere(m), active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, color: true, reviewLink: true, gbpReviewUrl: true, accountsFromId: true, accountsFrom: { select: { name: true, reviewLink: true, gbpReviewUrl: true } } } });
  const ids = brands.map(b => b.id);
  const requests = await prisma.marketingReviewRequest.findMany({
    where: { brandId: { in: ids }, ...(status === "draft" ? { status: { in: ["draft", "failed"] } } : status === "all" ? {} : { status }) },
    orderBy: { createdAt: "desc" }, take: 200,
    select: { id: true, brandId: true, source: true, sourceId: true, title: true, contactName: true, email: true, subject: true, body: true, status: true, reason: true, sentAt: true, lastError: true, createdAt: true, sentBy: { select: { name: true } } },
  });
  const counts = await prisma.marketingReviewRequest.groupBy({ by: ["status"], where: { brandId: { in: ids } }, _count: true });
  const out = [];
  for (const b of brands) out.push({ id: b.id, name: b.name, color: b.color, reviewLink: b.reviewLink, accountsFrom: b.accountsFrom?.name ?? null, link: reviewLinkFor(b), approves: await approvesBrand(m, b.id) });
  return NextResponse.json({ admin: m.admin, brands: out, requests, counts: Object.fromEntries(counts.map(c => [c.status, c._count])) });
}

export async function POST() {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  if (!m.admin) return NextResponse.json({ error: "Only admins can do this" }, { status: 403 });
  return NextResponse.json(await findRequests());
}
