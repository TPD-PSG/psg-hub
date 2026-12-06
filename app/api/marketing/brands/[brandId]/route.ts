// One marketing brand (admins): PUT changes it (voice, colour, company, channels, approvers);
// DELETE removes one with no posts, otherwise it's switched off instead.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ADMIN_ONLY, marketingUser } from "@/lib/marketing";
import { brandData } from "@/lib/marketingBrands";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ brandId: string }> };

async function load(ctx: Ctx) {
  const id = Number((await ctx.params).brandId);
  return Number.isInteger(id) ? prisma.marketingBrand.findUnique({ where: { id }, include: { channels: true } }) : null;
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  if (!m.admin) return ADMIN_ONLY();
  const b = await load(ctx);
  if (!b) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const d = await brandData(await req.json().catch(() => ({})), false, b.id);
  if ("error" in d) return NextResponse.json({ error: d.error }, { status: 400 });
  await prisma.$transaction(async tx => {
    await tx.marketingBrand.update({ where: { id: b.id }, data: d.fields });
    if (d.hasChannels) {
      // Keep channels that stay (and their connection); add new ones; drop unticked ones
      const gone = b.channels.filter(c => !d.channels.includes(c.platform)).map(c => c.id);
      if (gone.length) await tx.marketingChannel.deleteMany({ where: { id: { in: gone } } });
      const add = d.channels.filter(p => !b.channels.some(c => c.platform === p));
      if (add.length) await tx.marketingChannel.createMany({ data: add.map(platform => ({ brandId: b.id, platform })) });
    }
    if (d.hasApprovers) {
      await tx.marketingBrandApprover.deleteMany({ where: { brandId: b.id } });
      if (d.approverIds.length) await tx.marketingBrandApprover.createMany({ data: d.approverIds.map(userId => ({ brandId: b.id, userId })) });
    }
  });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  if (!m.admin) return ADMIN_ONLY();
  const b = await load(ctx);
  if (!b) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const posts = await prisma.marketingPost.count({ where: { brandId: b.id } });
  if (posts) {
    await prisma.marketingBrand.update({ where: { id: b.id }, data: { active: false } });
    return NextResponse.json({ ok: true, switchedOff: true });
  }
  await prisma.marketingBrand.delete({ where: { id: b.id } });
  return NextResponse.json({ ok: true });
}
