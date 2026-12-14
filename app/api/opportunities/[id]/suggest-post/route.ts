// "Suggest a post" on a won BD deal (14 Dec 2026): a draft post for Marketing, in the company's brand.
// It goes out only once approved in a weekly batch, like every draft. One per deal: asking again opens
// the one already made. (The marketing bot also picks up won deals that have no post yet.)
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { denyOutOfScope } from "@/lib/companyScope";
import { dealPostDraft } from "@/lib/dealPostCore";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const outOfScope = await denyOutOfScope("opportunity", (await params).id);
  if (outOfScope) return outOfScope;
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const u = session.user as { id?: string; role?: string };
  if (u.role !== "admin" && u.role !== "member") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const id = Number((await params).id) || 0;
  const d = await prisma.opportunity.findUnique({ where: { id }, select: { id: true, title: true, type: true, stage: true, lostReason: true, entityId: true, productionId: true, client: { select: { name: true } }, entity: { select: { name: true } } } });
  if (!d) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (d.stage !== "won") return NextResponse.json({ error: "Only a won deal can have a post suggested" }, { status: 400 });
  const had = await prisma.marketingPost.findFirst({ where: { sourceType: "deal_won", sourceId: d.id, status: { not: "cancelled" } }, select: { id: true } });
  if (had) return NextResponse.json({ id: had.id, existing: true });
  const brand = (d.entityId ? await prisma.marketingBrand.findFirst({ where: { active: true, entityId: d.entityId }, select: { id: true } }) : null)
    ?? await prisma.marketingBrand.findFirst({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true } });
  const draft = dealPostDraft({ id: d.id, title: d.title, type: d.type, clientName: d.client?.name ?? null, companyName: d.entity?.name ?? null, reason: d.lostReason });
  const post = await prisma.marketingPost.create({
    data: { ...draft, status: "draft", brandId: brand?.id ?? null, productionId: d.productionId, sourceType: "deal_won", sourceId: d.id, sourceLabel: d.title, createdByUserId: Number(u.id) || null },
    select: { id: true },
  });
  return NextResponse.json({ id: post.id, existing: false }, { status: 201 });
}
