// One competitor (Marketing stage 3d-1). PUT: change it, or { active } to stop or restart watching.
// DELETE: take it off the list, with its saved pages and news.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser } from "@/lib/marketing";
import { competitorInput } from "@/lib/marketingCompetitorCore";
import { COMPETITOR_SELECT } from "@/lib/marketingCompetitors";

export const dynamic = "force-dynamic";

async function load(params: Promise<{ id: string }>) {
  const m = await marketingUser();
  if ("error" in m) return { error: m.error };
  const id = Number((await params).id);
  const c = Number.isInteger(id) ? await prisma.marketingCompetitor.findUnique({ where: { id }, select: { id: true } }) : null;
  if (!c) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { m, id };
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if ("error" in l) return l.error;
  const b = await req.json().catch(() => ({}));
  if (Object.keys(b).length === 1 && typeof b.active === "boolean") {
    return NextResponse.json(await prisma.marketingCompetitor.update({ where: { id: l.id }, data: { active: b.active }, select: COMPETITOR_SELECT }));
  }
  const r = competitorInput(b);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  if (await prisma.marketingCompetitor.findFirst({ where: { name: r.name, id: { not: l.id } }, select: { id: true } })) return NextResponse.json({ error: `${r.name} is already on the list` }, { status: 409 });
  const c = await prisma.marketingCompetitor.update({ where: { id: l.id }, data: { ...r, pages: JSON.stringify(r.pages) }, select: COMPETITOR_SELECT });
  // Pages no longer watched: forget what they said
  await prisma.marketingCompetitorPage.deleteMany({ where: { competitorId: l.id, url: { notIn: r.pages } } });
  return NextResponse.json({ ...c, pages: r.pages });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if ("error" in l) return l.error;
  await prisma.marketingCompetitor.delete({ where: { id: l.id } });
  return NextResponse.json({ ok: true });
}
