// One marketing post: PUT changes it (only Draft or Cancelled by hand); DELETE removes a draft
// (its maker or an admin). Posted ones stay for the record. Changing an approved post puts it back
// in its batch to be approved again (stage 1d), and the change is recorded.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser, seesBrand } from "@/lib/marketing";
import { POST_INCLUDE, postData } from "@/lib/marketingPosts";

export const dynamic = "force-dynamic";

// Fields that change what goes out (an approved post changed in these needs approving again)
const CONTENT = ["title", "caption", "channel", "brandId", "scheduledAt", "assetIds", "link", "productionId", "imageUrl", "tags"];

type Ctx = { params: Promise<{ id: string }> };

async function find(ctx: Ctx) {
  const id = Number((await ctx.params).id);
  return Number.isInteger(id) ? prisma.marketingPost.findUnique({ where: { id }, select: { id: true, status: true, channel: true, brandId: true, createdByUserId: true, batchId: true, title: true, brand: { select: { name: true } } } }) : null;
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const p = await find(ctx);
  if (!p || !(await seesBrand(m, p.brandId))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (p.status === "posted") return NextResponse.json({ error: "This has already been posted" }, { status: 409 });
  if (p.status === "posting") return NextResponse.json({ error: "This is being posted right now: try again in a minute" }, { status: 409 });
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const d = await postData(m, body, false, p);
  if ("error" in d) return NextResponse.json({ error: d.error }, { status: 400 });
  // A failed post (stage 1e) counts too: fixing it sends it back for approval, with a fresh try
  const approved = ["approved", "scheduled", "failed"].includes(p.status);
  const cancelling = approved && d.data.status === "cancelled";
  const changing = approved && !cancelling && CONTENT.some(k => k in body);
  if (changing) d.data.status = "in_batch";
  const post = await prisma.marketingPost.update({
    where: { id: p.id },
    data: { ...d.data, ...(changing || cancelling ? { attempts: 0, lastError: null } : {}), ...(d.assetIds ? { assets: { deleteMany: {}, create: d.assetIds.map(assetId => ({ assetId })) } } : {}) },
    include: POST_INCLUDE,
  });
  if (changing || cancelling) {
    await prisma.marketingAudit.create({ data: { userId: m.userId, action: changing ? "changed" : "cancelled", postId: p.id, batchId: p.batchId, brandName: post.brand?.name ?? p.brand?.name ?? null, channel: post.channel, title: post.title, detail: changing ? "Changed after approval: waiting to be approved again" : null } });
    if (changing && p.batchId) await prisma.marketingBatch.update({ where: { id: p.batchId }, data: { approvedAt: null, approvedById: null } });
  }
  return NextResponse.json(post);
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const p = await find(ctx);
  if (!p || !(await seesBrand(m, p.brandId))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!["draft", "sent_back", "cancelled"].includes(p.status)) return NextResponse.json({ error: "Only drafts can be deleted" }, { status: 409 });
  if (!m.admin && p.createdByUserId !== m.userId) return NextResponse.json({ error: "Only its maker or an admin can delete it" }, { status: 403 });
  await prisma.marketingPost.delete({ where: { id: p.id } });
  return NextResponse.json({ ok: true });
}
