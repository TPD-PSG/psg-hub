// Replacing TeamTrack, switch-over (7 Dec 2026): the checklist for switching TeamTrack off. GET for
// anyone who can see crew; PUT { key, done } ticks an item (people who can change crew).
import { NextRequest, NextResponse } from "next/server";
import { crewUser } from "@/lib/crewPeople";
import { checklist, isItem, tickItem } from "@/lib/teamtrackSwitchover";

export const dynamic = "force-dynamic";

export async function GET() {
  const u = await crewUser();
  if ("error" in u) return u.error;
  return NextResponse.json({ items: await checklist(), canEdit: u.canEdit });
}

export async function PUT(req: NextRequest) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  if (!u.canEdit) return NextResponse.json({ error: "Only people who can change crew tick the checklist" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  if (!isItem(b.key) || typeof b.done !== "boolean") return NextResponse.json({ error: "Pick an item to tick" }, { status: 400 });
  await tickItem(b.key, b.done, u.userId);
  return NextResponse.json({ items: await checklist(), canEdit: true });
}
