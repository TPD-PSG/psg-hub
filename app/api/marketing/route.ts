// Marketing posts (rebuilt 6 Dec 2026 for the Marketing module): one brand on one channel each.
// GET ?month=YYYY-MM or ?from=&to= (dates), ?status=, ?brandId=, ?channel=, ?campaignId=. POST adds a draft.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser, postWhere } from "@/lib/marketing";
import { POST_INCLUDE, postData } from "@/lib/marketingPosts";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const q = req.nextUrl.searchParams;
  const where: Record<string, unknown> = { ...postWhere(m) };
  const status = q.get("status");
  if (status) where.status = status;
  const brandId = Number(q.get("brandId"));
  if (brandId) where.brandId = brandId;
  const campaignId = Number(q.get("campaignId"));
  if (campaignId) where.campaignId = campaignId;
  const channel = q.get("channel");
  if (channel) where.channel = channel;
  const month = q.get("month");
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    const [y, mo] = month.split("-").map(Number);
    where.scheduledAt = { gte: new Date(y, mo - 1, 1), lt: new Date(y, mo, 1) };
  } else if (q.get("from") && q.get("to")) {
    const from = new Date(q.get("from")!), to = new Date(q.get("to")!);
    if (!isNaN(+from) && !isNaN(+to)) where.scheduledAt = { gte: from, lt: to };
  }
  const posts = await prisma.marketingPost.findMany({ where, orderBy: [{ scheduledAt: "asc" }, { id: "asc" }], include: POST_INCLUDE, take: 500 });
  return NextResponse.json(posts);
}

export async function POST(req: NextRequest) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const body = await req.json().catch(() => ({}));
  const d = await postData(m, { ...body, status: "draft" }, true);
  if ("error" in d) return NextResponse.json({ error: d.error }, { status: 400 });
  const post = await prisma.marketingPost.create({
    data: { ...(d.data as { title: string }), status: "draft", createdByUserId: m.userId, ...(d.assetIds?.length ? { assets: { create: d.assetIds.map(assetId => ({ assetId })) } } : {}) },
    include: POST_INCLUDE,
  });
  return NextResponse.json(post, { status: 201 });
}
