// Replacing TeamTrack, stage 1a: the other jobs a person can do, besides their main department.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { cleanSkills } from "@/lib/crewCore";
import { crewProfile, crewUser } from "@/lib/crewPeople";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await crewUser();
  if ("error" in me) return me.error;
  const crewId = Number((await params).id);
  if (!Number.isInteger(crewId) || !(await prisma.crew.findUnique({ where: { id: crewId }, select: { id: true } }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const skills = cleanSkills((await req.json().catch(() => ({}))).skills);
  if (!skills) return NextResponse.json({ error: "Send a list of skills" }, { status: 400 });
  await prisma.crew.update({ where: { id: crewId }, data: { skills: JSON.stringify(skills) } });
  return NextResponse.json(await crewProfile(crewId, me.canEdit));
}
