// A build's stages (TWS stage rework, 1 Dec 2026). GET lists every stage with where the build is in
// it. POST { stage, action: "start" | "complete" | "reopen" | "notes", notes?, override?, overrideReason? }.
// Any PSG staff can do this (no money involved); from Build on, starting waits for drawings sign-off.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { denyOutOfScope } from "@/lib/companyScope";
import { requireJobViewer } from "@/lib/jobData";
import { normStage } from "@/lib/buildStages";
import { stagesFor, startStage, completeStage, reopenStage, stageNotes, type StageResult } from "@/lib/jobStages";

async function open(id: string) {
  const outOfScope = await denyOutOfScope("job", id);
  if (outOfScope) return { error: outOfScope };
  const v = await requireJobViewer();
  if ("error" in v) return v;
  const jobId = parseInt(id);
  const job = Number.isInteger(jobId) ? await prisma.job.findUnique({ where: { id: jobId }, select: { id: true, jobType: true, stage: true } }) : null;
  if (!job) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  if (job.jobType !== "workshop" && !job.stage) return { error: NextResponse.json({ error: "This job doesn't go through build stages" }, { status: 400 }) };
  return { v, jobId };
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await open((await params).id);
  if ("error" in o) return o.error;
  return NextResponse.json({ stages: await stagesFor(o.jobId), headline: (await prisma.job.findUnique({ where: { id: o.jobId }, select: { stage: true } }))?.stage ?? null });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await open((await params).id);
  if ("error" in o) return o.error;
  const b = await req.json().catch(() => ({}));
  const stage = normStage(b.stage);
  if (!stage) return NextResponse.json({ error: "Unknown stage" }, { status: 400 });
  const who = { userId: o.v.userId, role: o.v.role };
  let r: StageResult;
  if (b.action === "start") r = await startStage(o.jobId, stage, who, b.override ? { reason: typeof b.overrideReason === "string" ? b.overrideReason : "" } : undefined);
  else if (b.action === "complete") r = await completeStage(o.jobId, stage, who);
  else if (b.action === "reopen") r = await reopenStage(o.jobId, stage, who);
  else if (b.action === "notes") r = await stageNotes(o.jobId, stage, typeof b.notes === "string" && b.notes.trim() ? b.notes.trim().slice(0, 5000) : null);
  else return NextResponse.json({ error: "Start, complete, reopen or notes" }, { status: 400 });
  if ("error" in r) return NextResponse.json({ error: r.error, blockers: r.blockers, canOverride: r.canOverride }, { status: r.status });
  return NextResponse.json({ stages: await stagesFor(o.jobId), headline: (await prisma.job.findUnique({ where: { id: o.jobId }, select: { stage: true } }))?.stage ?? null });
}
