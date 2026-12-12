// Planned visits to the workshop for a build (designers, clients…), shown on Stage Door. PSG staff who can see
// the build. lib/jobVisits.ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { jobAccess } from "@/lib/jobDesign";
import { upcomingVisits, visitFields } from "@/lib/jobVisits";
import { londonToday } from "@/lib/stageDoorFeed";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await jobAccess((await params).id);
  if ("error" in a) return a.error;
  return NextResponse.json(await upcomingVisits(a.id, londonToday()));
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await jobAccess((await params).id);
  if ("error" in a) return a.error;
  const today = londonToday();
  const f = await visitFields(a.id, await req.json().catch(() => ({})), today);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  await prisma.jobVisit.create({ data: { ...f.data, jobId: a.id, createdById: a.v.userId } });
  return NextResponse.json(await upcomingVisits(a.id, today), { status: 201 });
}
