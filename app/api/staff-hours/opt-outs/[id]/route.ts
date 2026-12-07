// Replacing TeamTrack, stage 1d: someone gives notice to end their opt-out (admins record it; it ends three
// months later). PATCH { noticeAt }. DELETE removes an opt-out recorded by mistake.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isoDay } from "@/lib/crewCore";
import { optOutEnds } from "@/lib/workingTimeCore";

async function admin() {
  const session = await auth();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if ((session.user as { role?: string }).role !== "admin") return { error: NextResponse.json({ error: "Only admins change opt-outs" }, { status: 403 }) };
  return {};
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const a = await admin();
  if (a.error) return a.error;
  const id = Number((await params).id);
  const o = Number.isInteger(id) ? await prisma.workingTimeOptOut.findUnique({ where: { id } }) : null;
  if (!o) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (o.noticeAt) return NextResponse.json({ error: "Their notice is already recorded" }, { status: 409 });
  const b = await req.json().catch(() => ({}));
  const n = isoDay(b.noticeAt);
  if (!n || n < o.signedAt.toISOString().slice(0, 10)) return NextResponse.json({ error: "Give the date they gave notice (on or after they signed)" }, { status: 400 });
  const noticeAt = new Date(`${n}T00:00:00Z`);
  const saved = await prisma.workingTimeOptOut.update({ where: { id }, data: { noticeAt, endsAt: optOutEnds(noticeAt) } });
  return NextResponse.json({ endsAt: saved.endsAt!.toISOString().slice(0, 10) });
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const a = await admin();
  if (a.error) return a.error;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || !(await prisma.workingTimeOptOut.findUnique({ where: { id }, select: { id: true } }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.workingTimeOptOut.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
