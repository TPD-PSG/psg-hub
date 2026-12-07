// Replacing TeamTrack, stage 1a: record days a person has said they can't work.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readUnavailable } from "@/lib/crewCore";
import { crewProfile, crewUser } from "@/lib/crewPeople";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await crewUser();
  if ("error" in me) return me.error;
  const crewId = Number((await params).id);
  if (!Number.isInteger(crewId) || !(await prisma.crew.findUnique({ where: { id: crewId }, select: { id: true } }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = readUnavailable(await req.json().catch(() => ({})));
  if ("error" in b) return NextResponse.json({ error: b.error }, { status: 400 });
  await prisma.crewUnavailable.create({
    data: { crewId, startDate: new Date(`${b.startDate}T00:00:00Z`), endDate: new Date(`${b.endDate}T00:00:00Z`), reason: b.reason, addedById: me.userId || null },
  });
  return NextResponse.json(await crewProfile(crewId, me.canEdit), { status: 201 });
}
