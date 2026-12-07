// Crew skill ratings (7 Dec 2026): the one skill list. GET for anyone who can see crew (?levels=1 adds
// everyone's ratings for the directory filter; ?all=1 includes archived skills). POST changes the list:
// only people who can change crew.
import { NextRequest, NextResponse } from "next/server";
import { crewUser } from "@/lib/crewPeople";
import { allLevels, changeList, skillList } from "@/lib/skills";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  const sp = req.nextUrl.searchParams;
  return NextResponse.json({ groups: await skillList(sp.get("all") === "1"), canEdit: u.canEdit, ...(sp.get("levels") === "1" ? { levels: await allLevels() } : {}) });
}

export async function POST(req: NextRequest) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  if (!u.canEdit) return NextResponse.json({ error: "Only people who can change crew can change the skill list" }, { status: 403 });
  const r = await changeList(await req.json().catch(() => ({})));
  if ("error" in r) return NextResponse.json(r, { status: 400 });
  return NextResponse.json({ groups: await skillList(true), canEdit: true });
}
