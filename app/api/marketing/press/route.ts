// Marketing › Competitors, PR & bids: press releases (stage 3d-2). GET: releases, newest first, with
// how many journalists each would go to now, and the brands (with whether you approve each). POST { brandId, headline, body, embargoUntil,
// contactLine, mediaIds }: a draft.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { approvesBrand, brandWhere, marketingUser, postWhere, seesBrand } from "@/lib/marketing";
import { releaseInput } from "@/lib/marketingPressCore";
import { RELEASE_SELECT, recipientsOf } from "@/lib/marketingPress";

export const dynamic = "force-dynamic";

export async function GET() {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const list = await prisma.marketingPressRelease.findMany({ where: postWhere(m), orderBy: { createdAt: "desc" }, take: 50, select: RELEASE_SELECT });
  const out = [];
  for (const r of list) out.push({ ...r, mediaIds: JSON.parse(r.mediaIds || "[]"), wouldGo: r.status === "draft" ? (await recipientsOf(r)).length : r.recipients });
  const bs = await prisma.marketingBrand.findMany({ where: brandWhere(m), orderBy: { name: "asc" }, select: { id: true, name: true, color: true } });
  const brands = [];
  for (const b of bs) brands.push({ ...b, approves: await approvesBrand(m, b.id) });
  return NextResponse.json({ releases: out, brands, aiReady: !!process.env.ANTHROPIC_API_KEY });
}

export async function POST(req: Request) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const b = await req.json().catch(() => ({}));
  const brandId = Number(b.brandId);
  if (!Number.isInteger(brandId) || !(await seesBrand(m, brandId)) || !(await prisma.marketingBrand.findUnique({ where: { id: brandId }, select: { id: true } }))) return NextResponse.json({ error: "Which brand?" }, { status: 400 });
  const r = releaseInput(b);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  const x = await prisma.marketingPressRelease.create({ data: { ...r, brandId, mediaIds: JSON.stringify(r.mediaIds), createdById: m.userId }, select: RELEASE_SELECT });
  return NextResponse.json({ ...x, mediaIds: r.mediaIds }, { status: 201 });
}
