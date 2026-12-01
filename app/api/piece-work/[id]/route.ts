// A piece's work in one department: progress notes; { action: "complete" } (build work once its
// checklist is ticked and nothing's open; scenic only by the PM, after internal checks), which
// also clears the PM's check to-dos; { action: "reopen" } (PSG staff). DELETE removes work that
// hasn't been started (PSG staff).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { workerForWork, piecesView } from "@/lib/pieceServer";
import { completeBlock, stageOfDepartment, statusAfterProgress } from "@/lib/pieceWork";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await workerForWork(Number((await params).id));
  if ("error" in o) return o.error;
  const { w, work } = o;
  const stage = stageOfDepartment(work.department)!;
  const b = await req.json().catch(() => ({}));
  if (b.action === "complete") {
    const open = await prisma.pieceIssue.count({ where: { partId: work.partId, department: work.department, status: "open" } });
    const why = completeBlock(work, work.checks, open, w.pm);
    if (why) return NextResponse.json({ error: why }, { status: 409 });
    await prisma.pieceWork.update({ where: { id: work.id }, data: { status: "done", completedAt: new Date(), completedById: w.userId } });
    const tasks: number[] = (() => { try { return JSON.parse(work.checkTaskIds ?? "[]"); } catch { return []; } })();
    if (tasks.length) await prisma.task.updateMany({ where: { id: { in: tasks }, status: { not: "done" } }, data: { status: "done" } });
  } else if (b.action === "reopen") {
    if (!w.staff) return NextResponse.json({ error: "PSG staff reopen work" }, { status: 403 });
    if (work.status !== "done") return NextResponse.json({ error: "It isn't complete" }, { status: 409 });
    const backToChecks = work.department === "scenic" && !!work.submittedAt;
    await prisma.pieceWork.update({ where: { id: work.id }, data: { status: backToChecks ? "checks" : "on", completedAt: null, completedById: null } });
    // Back to awaiting checks: the PM's "Check … scenic finish" to-dos are open again (audit 1 Dec)
    if (backToChecks) {
      const tasks: number[] = (() => { try { return JSON.parse(work.checkTaskIds ?? "[]"); } catch { return []; } })();
      if (tasks.length) await prisma.task.updateMany({ where: { id: { in: tasks }, status: "done" }, data: { status: "todo" } });
    }
  } else if ("notes" in b) {
    const notes = typeof b.notes === "string" && b.notes.trim() ? b.notes.trim().slice(0, 5000) : null;
    await prisma.pieceWork.update({ where: { id: work.id }, data: { notes, status: statusAfterProgress(work.status, !!notes) } });
  } else return NextResponse.json({ error: "Notes, complete or reopen" }, { status: 400 });
  return NextResponse.json(await piecesView(w, stage));
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await workerForWork(Number((await params).id));
  if ("error" in o) return o.error;
  if (!o.w.staff) return NextResponse.json({ error: "PSG staff remove work" }, { status: 403 });
  if (o.work.status !== "todo") return NextResponse.json({ error: "It's been started, so it stays" }, { status: 409 });
  await prisma.pieceWork.delete({ where: { id: o.work.id } });
  return NextResponse.json(await piecesView(o.w, stageOfDepartment(o.work.department)!));
}
