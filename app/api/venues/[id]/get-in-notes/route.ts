// Get-in notes for a venue (14 Dec 2026): what we learnt getting in there ("dock opens 8am, 7.5t max").
// The same notes as the venue fit check's known problems, so every tour going there sees them too.
// PSG staff read and add; whoever added one, or an admin, removes it.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { isStaffRole } from "@/lib/spaceStaffPage";
import { NeedsInputError, parseNote } from "@/lib/fitCheckCore";

async function who() {
  const session = await auth();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const u = session.user as { id?: string; role?: string };
  if (!isStaffRole(u.role)) return { error: NextResponse.json({ error: "PSG staff only" }, { status: 403 }) };
  return { userId: Number(u.id) || null, admin: u.role === "admin" };
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const w = await who(); if ("error" in w) return w.error;
  const venueId = Number((await params).id) || 0;
  const notes = await prisma.venueFitNote.findMany({ where: { venueId }, orderBy: { createdAt: "desc" }, take: 200 });
  const ids = [...new Set(notes.map(n => n.createdById).filter((x): x is number => !!x))];
  const users = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map(u => [u.id, u.name]));
  return NextResponse.json(notes.map(n => ({ id: n.id, text: n.text, createdAt: n.createdAt, by: n.createdById ? users.get(n.createdById) ?? null : null, mine: !!w.userId && n.createdById === w.userId, canRemove: w.admin || (!!w.userId && n.createdById === w.userId) })));
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const w = await who(); if ("error" in w) return w.error;
  const venueId = Number((await params).id) || 0;
  if (!(await prisma.venue.count({ where: { id: venueId } }))) return NextResponse.json({ error: "Venue not found" }, { status: 404 });
  let text: string;
  try { text = parseNote((await req.json().catch(() => ({})) as { text?: unknown }).text); } catch (e) {
    if (e instanceof NeedsInputError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
  const note = await prisma.venueFitNote.create({ data: { venueId, text, createdById: w.userId }, select: { id: true } });
  return NextResponse.json(note, { status: 201 });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const w = await who(); if ("error" in w) return w.error;
  const venueId = Number((await params).id) || 0;
  const noteId = Number(new URL(req.url).searchParams.get("noteId")) || 0;
  const note = await prisma.venueFitNote.findFirst({ where: { id: noteId, venueId } });
  if (!note) return NextResponse.json({ error: "Note not found" }, { status: 404 });
  if (!w.admin && note.createdById !== w.userId) return NextResponse.json({ error: "Only whoever added it, or an admin, can remove it" }, { status: 403 });
  await prisma.venueFitNote.delete({ where: { id: note.id } });
  return NextResponse.json({ ok: true });
}
