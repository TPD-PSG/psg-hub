import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRecordAccess } from "@/lib/access";

// Take it: give yourself a task nobody has been given yet. Anyone who can open the task's production can.
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rec = await requireRecordAccess("task", id);
  if ("error" in rec) return rec.error;
  const task = await prisma.task.findUnique({ where: { id: Number(id) }, select: { id: true, productionId: true } });
  if (!task) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!task.productionId) return NextResponse.json({ error: "Only tasks on a production can be taken" }, { status: 400 });
  if (rec.role !== "admin" && rec.role !== "member") return NextResponse.json({ error: "Only PSG staff can take tasks" }, { status: 403 });
  if (rec.hidden.has("tasks")) return NextResponse.json({ error: "You don't have access to this section" }, { status: 403 });
  // Only if it's still free: two people pressing Take it at once can't both get it
  const { count } = await prisma.task.updateMany({ where: { id: task.id, assigneeUserId: null, assigneeName: null }, data: { assigneeUserId: rec.userId } });
  if (!count) return NextResponse.json({ error: "Someone has already been given this task" }, { status: 409 });
  return NextResponse.json({ ok: true });
}
