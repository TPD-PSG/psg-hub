// A build's end of build recap (outside /api/jobs so staff logins on the build can add to it):
// problems and how to put them right, what worked well, and lessons for next time.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { workerFor } from "@/lib/pieceServer";
import { parseLesson } from "@/lib/buildLessons";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const w = await workerFor(Number((await params).jobId));
  if ("error" in w) return w.error;
  const rows = await prisma.buildLesson.findMany({ where: { jobId: w.job.id }, orderBy: { createdAt: "asc" }, include: { author: { select: { name: true } } } });
  return NextResponse.json({
    me: { userId: w.userId, staff: w.staff, pm: w.pm },
    lessons: rows.map(r => ({ id: r.id, kind: r.kind, text: r.text, fix: r.fix, author: r.author?.name ?? null, createdAt: r.createdAt, canDelete: r.authorId === w.userId || w.pm })),
  });
}

export async function POST(req: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const w = await workerFor(Number((await params).jobId));
  if ("error" in w) return w.error;
  const l = parseLesson(await req.json().catch(() => null));
  if ("error" in l) return NextResponse.json({ error: l.error }, { status: 400 });
  const row = await prisma.buildLesson.create({ data: { jobId: w.job.id, authorId: w.userId, ...l } });
  return NextResponse.json({ id: row.id }, { status: 201 });
}
