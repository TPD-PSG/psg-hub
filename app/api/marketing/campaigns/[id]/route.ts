// One campaign (stage 2d). GET: it with its posts. PUT: change it (anyone in Marketing who can see
// it). DELETE: its maker or an admin; its posts stay, just no longer linked.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser, postWhere } from "@/lib/marketing";
import { campaignInput } from "@/lib/marketingCampaignCore";
import { asCampaign, CAMPAIGN_CHANNELS, seesCampaign, visibleBrandIds } from "@/lib/marketingCampaigns";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function load(ctx: Ctx) {
  const m = await marketingUser();
  if ("error" in m) return { error: m.error };
  const id = Number((await ctx.params).id);
  const row = Number.isInteger(id) ? await prisma.marketingCampaign.findUnique({ where: { id } }) : null;
  const seen = await visibleBrandIds(m);
  const c = row ? asCampaign(row) : null;
  if (!c || !seesCampaign(seen, c.brandIds)) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { m, c, seen };
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  const x = await load(ctx);
  if ("error" in x) return x.error;
  const posts = await prisma.marketingPost.findMany({
    where: { campaignId: x.c.id, ...postWhere(x.m) }, orderBy: [{ scheduledAt: "asc" }, { id: "asc" }],
    select: { id: true, title: true, channel: true, status: true, scheduledAt: true, postedUrl: true, brand: { select: { name: true, color: true } } },
  });
  return NextResponse.json({ ...x.c, posts });
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  const x = await load(ctx);
  if ("error" in x) return x.error;
  const d = campaignInput({ ...x.c, ...(await req.json().catch(() => ({}))) }, CAMPAIGN_CHANNELS);
  if ("error" in d) return NextResponse.json({ error: d.error }, { status: 400 });
  const real = await prisma.marketingBrand.count({ where: { id: { in: d.data.brandIds } } });
  if (real !== d.data.brandIds.length || (x.seen && d.data.brandIds.some(id => !x.seen!.has(id) && !x.c.brandIds.includes(id)))) return NextResponse.json({ error: "Pick brands from the list" }, { status: 400 });
  const c = await prisma.marketingCampaign.update({ where: { id: x.c.id }, data: { ...d.data, brandIds: JSON.stringify(d.data.brandIds), channels: JSON.stringify(d.data.channels) } });
  return NextResponse.json(asCampaign(c));
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const x = await load(ctx);
  if ("error" in x) return x.error;
  if (!x.m.admin && x.c.createdById !== x.m.userId) return NextResponse.json({ error: "Only its maker or an admin can delete it" }, { status: 403 });
  await prisma.marketingCampaign.delete({ where: { id: x.c.id } });
  return NextResponse.json({ ok: true });
}
