// Crew skill ratings (7 Dec 2026): one person's grid. GET to see it; PUT { skillId, level } to rate,
// { notes } for the skill notes, { accept: true } (all) or { accept: skillId } for their self-grades.
// Only people who can change crew; every change is logged.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { crewUser } from "@/lib/crewPeople";
import { acceptSelfGrades, setLevel, setSkillNotes, skillGrid } from "@/lib/skills";

export const dynamic = "force-dynamic";
type P = { params: Promise<{ id: string }> };

async function person(params: P["params"]) {
  const id = Number((await params).id);
  return Number.isInteger(id) && (await prisma.crew.findUnique({ where: { id }, select: { id: true } })) ? id : null;
}

export async function GET(_req: NextRequest, { params }: P) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  const id = await person(params);
  if (!id) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ...(await skillGrid(id)), canEdit: u.canEdit });
}

export async function PUT(req: NextRequest, { params }: P) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  if (!u.canEdit) return NextResponse.json({ error: "Only people who can change crew can change ratings" }, { status: 403 });
  const id = await person(params);
  if (!id) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  if ("skillId" in b) {
    const r = await setLevel(id, Number(b.skillId), b.level, u.userId);
    if ("error" in r) return NextResponse.json(r, { status: 400 });
  } else if ("notes" in b) await setSkillNotes(id, b.notes, u.userId);
  else if (b.accept === true) await acceptSelfGrades(id, u.userId);
  else if (Number.isInteger(b.accept)) await acceptSelfGrades(id, u.userId, b.accept);
  else return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
  return NextResponse.json({ ...(await skillGrid(id)), canEdit: true });
}
