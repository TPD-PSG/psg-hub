// Venue fit check part 3 (9 Dec 2026): known problems at a venue, added from a tour and flagged on
// every tour that goes there. POST {venueId, text}: PSG staff who can open this production.
// DELETE ?noteId=: whoever added it, or an admin.
import { NextResponse } from "next/server";
import { requireProductionAccess } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { NeedsInputError, parseNote } from "@/lib/fitCheckCore";

const staff = (role: string) => role === "admin" || role === "member";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id);
  if ("error" in access) return access.error;
  if (!staff(access.role)) return NextResponse.json({ error: "Only PSG staff can add venue problems" }, { status: 403 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const venueId = Number(b.venueId);
  if (!Number.isInteger(venueId) || venueId <= 0) return NextResponse.json({ error: "Pick a venue" }, { status: 400 });
  let text: string;
  try { text = parseNote(b.text); } catch (e) {
    if (e instanceof NeedsInputError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
  if (!(await prisma.venue.count({ where: { id: venueId } }))) return NextResponse.json({ error: "Venue not found" }, { status: 404 });
  const note = await prisma.venueFitNote.create({ data: { venueId, text, createdById: access.userId }, select: { id: true } });
  return NextResponse.json(note, { status: 201 });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id);
  if ("error" in access) return access.error;
  const noteId = Number(new URL(req.url).searchParams.get("noteId"));
  const note = Number.isInteger(noteId) && noteId > 0 ? await prisma.venueFitNote.findUnique({ where: { id: noteId } }) : null;
  if (!note) return NextResponse.json({ error: "Note not found" }, { status: 404 });
  if (access.role !== "admin" && note.createdById !== access.userId) return NextResponse.json({ error: "Only whoever added it, or an admin, can remove it" }, { status: 403 });
  await prisma.venueFitNote.delete({ where: { id: note.id } });
  return NextResponse.json({ ok: true });
}
