// Replacing TeamTrack, stage 1a: one person's profile (skills, qualifications, can't-work dates, past work).
import { NextRequest, NextResponse } from "next/server";
import { crewProfile, crewUser } from "@/lib/crewPeople";

export const dynamic = "force-dynamic";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await crewUser();
  if ("error" in me) return me.error;
  const id = Number((await params).id);
  const p = Number.isInteger(id) ? await crewProfile(id, me.canEdit) : null;
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(p);
}
