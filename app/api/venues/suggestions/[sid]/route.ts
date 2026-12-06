// Venue directory part 3: approve or turn down one suggestion. { approve: boolean, note? }
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { isStaffRole } from "@/lib/spaceStaffPage";
import { touchVenue } from "@/lib/night-run-sync";
import { prisma } from "@/lib/prisma";
import { decideSuggestion } from "@/lib/venueDirectoryApi";
import { InputError } from "@/lib/night-run-sync";

export async function POST(req: NextRequest, { params }: { params: Promise<{ sid: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const user = session.user as { id?: string; role?: string };
  if (!isStaffRole(user.role)) return NextResponse.json({ error: "Only PSG staff can change the venue directory" }, { status: 403 });
  const id = Number((await params).sid);
  const body = await req.json().catch(() => ({})) as { approve?: unknown; note?: unknown };
  if (typeof body.approve !== "boolean") return NextResponse.json({ error: "Approve or turn it down" }, { status: 400 });
  const note = typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 1000) : null;
  let r;
  try {
    r = Number.isInteger(id) ? await decideSuggestion(id, body.approve, Number(user.id), note) : "not_found";
  } catch (e) {
    // The suggestion was valid when sent; if it no longer applies, say so rather than half-apply it
    if (e instanceof InputError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
  if (r === "not_found") return NextResponse.json({ error: "Suggestion not found" }, { status: 404 });
  if (r === "done") return NextResponse.json({ error: "Someone has already dealt with this one" }, { status: 409 });
  if (r === "venue_gone") return NextResponse.json({ error: "That venue has been deleted from the directory" }, { status: 409 });
  const s = await prisma.venueSuggestion.findUnique({ where: { id }, select: { venueId: true, status: true } });
  if (s?.venueId) await touchVenue(s.venueId);
  return NextResponse.json({ ok: true, status: s?.status, venueId: s?.venueId ?? null });
}
