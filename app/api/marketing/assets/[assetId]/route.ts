// One marketing asset: PUT changes its details or rights (a production's photos can't be cleared
// before sign-off); DELETE removes it unless it's on something already posted.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { removeFile } from "@/lib/storage";
import { assetWhere, marketingUser, seesBrand } from "@/lib/marketing";
import { ASSET_SELECT, KINDS, allowedRights } from "@/lib/marketingAssets";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ assetId: string }> };

async function find(ctx: Ctx, where: object) {
  const id = Number((await ctx.params).assetId);
  return Number.isInteger(id) ? prisma.marketingAsset.findFirst({ where: { id, ...where }, select: { id: true, productionId: true, rights: true, fileKey: true } }) : null;
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const a = await find(ctx, assetWhere(m));
  if (!a) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const data: Record<string, unknown> = {};
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) || null : null);
  if ("title" in b) { const t = text(b.title, 150); if (!t) return NextResponse.json({ error: "Give it a title" }, { status: 400 }); data.title = t; }
  if ("kind" in b) { if (!KINDS.includes(b.kind as (typeof KINDS)[number])) return NextResponse.json({ error: "Pick photo, logo or video" }, { status: 400 }); data.kind = b.kind; }
  if ("brandId" in b) {
    const id = Number(b.brandId) || null;
    if (id ? !(await seesBrand(m, id)) : m.limit !== null) return NextResponse.json({ error: "Pick which brand it's for" }, { status: 400 });
    data.brandId = id;
  }
  if ("needsCredit" in b) data.needsCredit = b.needsCredit === true;
  if ("creditLine" in b) data.creditLine = text(b.creditLine, 200);
  if ("tags" in b) data.tags = text(b.tags, 300);
  if ("rightsNote" in b) data.rightsNote = text(b.rightsNote, 300);
  if ("rights" in b && b.rights !== a.rights) {
    const r = await allowedRights(a.productionId, String(b.rights));
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
    data.rights = r.rights;
  }
  const asset = await prisma.marketingAsset.update({ where: { id: a.id }, data, select: ASSET_SELECT });
  return NextResponse.json(asset);
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const a = await find(ctx, assetWhere(m));
  if (!a) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (await prisma.marketingPostAsset.count({ where: { assetId: a.id, post: { status: { in: ["posted", "scheduled", "approved"] } } } }))
    return NextResponse.json({ error: "It's on a post that's approved or already out, so it's kept. Mark it not for use instead." }, { status: 409 });
  await prisma.marketingAsset.delete({ where: { id: a.id } });
  await removeFile(a.fileKey).catch(() => {});
  return NextResponse.json({ ok: true });
}
