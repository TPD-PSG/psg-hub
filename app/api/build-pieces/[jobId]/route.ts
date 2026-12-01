// A build's pieces (outside /api/jobs, which is staff-only, so staff logins on the build can use it) for the Build or Scenic stage (?stage=build|scenic): each piece's work by
// department with its checklist, drawings and references, problems and questions, and (Scenic)
// the approved samples. Staff on the build and staff logins who are on it. POST adds a department's
// work to a piece (PSG staff).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { workerFor, piecesView, addWork } from "@/lib/pieceServer";
import { stageOfDepartment, type WorkStage } from "@/lib/pieceWork";

const stageOf = (req: Request): WorkStage | null => { const s = new URL(req.url).searchParams.get("stage"); return s === "build" || s === "scenic" ? s : null; };

export async function GET(req: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const stage = stageOf(req);
  if (!stage) return NextResponse.json({ error: "Build or scenic" }, { status: 400 });
  const w = await workerFor(Number((await params).jobId));
  if ("error" in w) return w.error;
  return NextResponse.json(await piecesView(w, stage));
}

export async function POST(req: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const w = await workerFor(Number((await params).jobId));
  if ("error" in w) return w.error;
  if (!w.staff) return NextResponse.json({ error: "PSG staff add the work" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const stage = stageOfDepartment(b.department);
  if (!stage) return NextResponse.json({ error: "Carpentry, fabrication, prop making or scenic" }, { status: 400 });
  const partId = Number(b.partId);
  if (!(await prisma.buildPart.count({ where: { id: partId, jobId: w.job.id } }))) return NextResponse.json({ error: "Pick one of this build's pieces" }, { status: 400 });
  if (await prisma.pieceWork.count({ where: { partId, department: b.department } })) return NextResponse.json({ error: "That piece already has it" }, { status: 409 });
  await addWork(partId, b.department);
  return NextResponse.json(await piecesView(w, stage), { status: 201 });
}
