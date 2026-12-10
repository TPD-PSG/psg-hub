// Replacing TeamTrack, stage 1d: record a signed Working Time opt-out (admins only). POST { userId, signedAt, note }.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isoDay } from "@/lib/crewCore";
import { optOutState } from "@/lib/workingTimeCore";
import { londonToday } from "@/lib/today";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const u = session.user as { id?: string; role?: string };
  if (u.role !== "admin") return NextResponse.json({ error: "Only admins record opt-outs" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const userId = Number(b.userId);
  const who = Number.isInteger(userId) ? await prisma.user.findUnique({ where: { id: userId }, select: { role: true, deactivatedAt: true } }) : null;
  if (!who || who.deactivatedAt || (who.role !== "admin" && who.role !== "member")) return NextResponse.json({ error: "Pick someone on the PSG staff" }, { status: 400 });
  const signed = isoDay(b.signedAt);
  if (!signed || signed > londonToday()) return NextResponse.json({ error: "Give the date they signed it (not in the future)" }, { status: 400 });
  const current = await prisma.workingTimeOptOut.findFirst({ where: { userId }, orderBy: { signedAt: "desc" } });
  if (current && optOutState(current) !== "ended") return NextResponse.json({ error: "They already have a current opt-out." }, { status: 409 });
  await prisma.workingTimeOptOut.create({
    data: { userId, signedAt: new Date(`${signed}T00:00:00Z`), note: typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 300) : null, recordedById: Number(u.id) || null },
  });
  return NextResponse.json({ ok: true }, { status: 201 });
}
