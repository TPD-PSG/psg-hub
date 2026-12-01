// Tick, untick, reword or remove a checklist item (anyone working on the build; not once complete).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { workerForWork, piecesView } from "@/lib/pieceServer";
import { stageOfDepartment, statusAfterProgress } from "@/lib/pieceWork";

async function open(id: string) {
  const c = /^\d+$/.test(id) ? await prisma.pieceCheck.findUnique({ where: { id: Number(id) }, select: { id: true, workId: true } }) : null;
  if (!c) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const o = await workerForWork(c.workId);
  if ("error" in o) return o;
  if (o.work.status === "done") return { error: NextResponse.json({ error: "It's complete: reopen it first" }, { status: 409 }) };
  return { ...o, check: c };
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await open((await params).id);
  if ("error" in o) return o.error;
  const b = await req.json().catch(() => ({}));
  const data: Record<string, unknown> = {};
  if (typeof b.done === "boolean") Object.assign(data, b.done ? { done: true, doneById: o.w.userId, doneAt: new Date() } : { done: false, doneById: null, doneAt: null });
  if (typeof b.text === "string") { const t = b.text.trim().replace(/\s+/g, " ").slice(0, 200); if (!t) return NextResponse.json({ error: "Say what needs checking" }, { status: 400 }); data.text = t; }
  await prisma.pieceCheck.update({ where: { id: o.check.id }, data });
  if (b.done === true) await prisma.pieceWork.update({ where: { id: o.work.id }, data: { status: statusAfterProgress(o.work.status, true) } });
  return NextResponse.json(await piecesView(o.w, stageOfDepartment(o.work.department)!));
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await open((await params).id);
  if ("error" in o) return o.error;
  await prisma.pieceCheck.delete({ where: { id: o.check.id } });
  return NextResponse.json(await piecesView(o.w, stageOfDepartment(o.work.department)!));
}
