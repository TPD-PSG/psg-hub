// Replacing TeamTrack, stage 1a: remove a can't-work block (they're free after all).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { crewProfile, crewUser } from "@/lib/crewPeople";

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ uid: string }> }) {
  const me = await crewUser();
  if ("error" in me) return me.error;
  const id = Number((await params).uid);
  const u = Number.isInteger(id) ? await prisma.crewUnavailable.findUnique({ where: { id }, select: { id: true, crewId: true } }) : null;
  if (!u) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.crewUnavailable.delete({ where: { id: u.id } });
  return NextResponse.json(await crewProfile(u.crewId, me.canEdit));
}
