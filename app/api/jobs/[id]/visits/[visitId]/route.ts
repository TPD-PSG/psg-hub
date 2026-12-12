import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { jobAccess } from "@/lib/jobDesign";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string; visitId: string }> }) {
  const p = await params;
  const a = await jobAccess(p.id);
  if ("error" in a) return a.error;
  const r = await prisma.jobVisit.deleteMany({ where: { id: Number(p.visitId) || 0, jobId: a.id } });
  return r.count ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
