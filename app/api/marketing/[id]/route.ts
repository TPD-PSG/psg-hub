// One marketing post: PUT changes it (only Draft or Cancelled by hand); DELETE removes a draft
// (its maker or an admin). Posted ones stay for the record.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser, seesBrand } from "@/lib/marketing";
import { POST_INCLUDE, postData } from "@/lib/marketingPosts";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function find(ctx: Ctx) {
  const id = Number((await ctx.params).id);
  return Number.isInteger(id) ? prisma.marketingPost.findUnique({ where: { id }, select: { id: true, status: true, channel: true, brandId: true, createdByUserId: true } }) : null;
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const p = await find(ctx);
  if (!p || !(await seesBrand(m, p.brandId))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (p.status === "posted") return NextResponse.json({ error: "This has already been posted" }, { status: 409 });
  const d = await postData(m, await req.json().catch(() => ({})), false, p);
  if ("error" in d) return NextResponse.json({ error: d.error }, { status: 400 });
  const post = await prisma.marketingPost.update({
    where: { id: p.id },
    data: { ...d.data, ...(d.assetIds ? { assets: { deleteMany: {}, create: d.assetIds.map(assetId => ({ assetId })) } } : {}) },
    include: POST_INCLUDE,
  });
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
