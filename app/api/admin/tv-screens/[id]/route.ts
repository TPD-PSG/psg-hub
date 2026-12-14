// Admin › TV screens: change a screen, give it a new link (the old one stops at once), or delete it.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { adminOnly, adminScreen, isOffice, newScreenToken, screenFields } from "@/lib/tvScreen";

export const dynamic = "force-dynamic";

async function screen(params: Promise<{ id: string }>) {
  const id = Number((await params).id);
  return Number.isInteger(id) && id > 0 ? prisma.tvScreen.findUnique({ where: { id } }) : null;
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await adminOnly();
  if ("error" in a) return a.error;
  const s = await screen(params);
  if (!s) return NextResponse.json({ error: "That screen has gone" }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  const f = screenFields(b, true);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  if (b.newLink === true) f.data.token = newScreenToken();
  // Money only ever on a PSG office screen
  if (!isOffice((f.data.place as string | undefined) ?? s.place)) f.data.showMoney = false;
  const u = await prisma.tvScreen.update({ where: { id: s.id }, data: f.data });
  return NextResponse.json({ screen: adminScreen(u) });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await adminOnly();
  if ("error" in a) return a.error;
  const s = await screen(params);
  if (!s) return NextResponse.json({ error: "That screen has gone" }, { status: 404 });
  await prisma.tvScreen.delete({ where: { id: s.id } });
  return NextResponse.json({ ok: true });
}
