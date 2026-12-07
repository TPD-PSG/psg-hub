// Replacing TeamTrack, stage 5d (7 Dec 2026): someone's ratings for their directory profile: the
// average, how many, and each with the job, who gave it and the note. Crew permission only.
import { NextRequest, NextResponse } from "next/server";
import { crewUser } from "@/lib/crewPeople";
import { crewRatingList } from "@/lib/crewRatings";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  if (!u.canEdit) return NextResponse.json({ error: "Ratings are for people with the Crew permission" }, { status: 403 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(await crewRatingList(id));
}
