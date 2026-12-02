// Remove a recap entry: whoever wrote it, or the build's PM (workshop managers and admins).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { workerFor } from "@/lib/pieceServer";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const row = Number.isInteger(id) ? await prisma.buildLesson.findUnique({ where: { id }, select: { jobId: true, authorId: true } }) : null;
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const w = await workerFor(row.jobId);
  if ("error" in w) return w.error;
  if (row.authorId !== w.userId && !w.pm) return NextResponse.json({ error: "Only whoever wrote it or the build's PM can remove it" }, { status: 403 });
  await prisma.buildLesson.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
