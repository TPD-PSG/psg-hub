// One tracked keyword (stage 2b): PUT { targetPage } changes the page it should rank with; DELETE
// stops tracking it (its weeks go with it).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser, seesBrand } from "@/lib/marketing";
import { cleanPage } from "@/lib/marketingSeoCore";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

async function find(m: Exclude<Awaited<ReturnType<typeof marketingUser>>, { error: unknown }>, ctx: Ctx) {
  const k = await prisma.marketingKeyword.findUnique({ where: { id: Number((await ctx.params).id) || 0 }, select: { id: true, brandId: true } });
  return k && (await seesBrand(m, k.brandId)) ? k : null;
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const k = await find(m, ctx);
  if (!k) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await req.json().catch(() => ({})) as { targetPage?: unknown };
  const targetPage = cleanPage(body.targetPage);
  if (targetPage === false) return NextResponse.json({ error: "The page must be a full web address (https://…)" }, { status: 400 });
  return NextResponse.json(await prisma.marketingKeyword.update({ where: { id: k.id }, data: { targetPage } }));
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const k = await find(m, ctx);
  if (!k) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.marketingKeyword.delete({ where: { id: k.id } });
  return NextResponse.json({ ok: true });
}
