// One journalist on the media list (stage 3d-2). PUT: change them (or { resubscribe: true } after
// they've asked again). DELETE: take them off.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { marketingUser } from "@/lib/marketing";
import { mediaInput } from "@/lib/marketingPressCore";

export const dynamic = "force-dynamic";

async function load(params: Promise<{ id: string }>) {
  const m = await marketingUser();
  if ("error" in m) return { error: m.error };
  const id = Number((await params).id);
  const c = Number.isInteger(id) ? await prisma.marketingMediaContact.findUnique({ where: { id } }) : null;
  if (!c) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { m, c };
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if ("error" in l) return l.error;
  const body = await req.json().catch(() => ({}));
  if (body.resubscribe === true) {
    await prisma.marketingMediaContact.update({ where: { id: l.c.id }, data: { unsubscribedAt: null } });
    return NextResponse.json({ ok: true });
  }
  const r = mediaInput(body);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  if (r.email !== l.c.email && await prisma.marketingMediaContact.findUnique({ where: { email: r.email }, select: { id: true } })) return NextResponse.json({ error: `${r.email} is already on the media list` }, { status: 409 });
  await prisma.marketingMediaContact.update({ where: { id: l.c.id }, data: { ...r, brandIds: JSON.stringify(r.brandIds) } });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await load(params);
  if ("error" in l) return l.error;
  await prisma.marketingMediaContact.delete({ where: { id: l.c.id } });
  return NextResponse.json({ ok: true });
}
