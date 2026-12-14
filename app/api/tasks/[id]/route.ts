import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { auth } from "@/auth";
import { requireRecordAccess } from "@/lib/access";
import { cleanRepeat } from "@/lib/taskRepeatCore";
import { repeatIfDone } from "@/lib/taskRepeat";
import { toDate } from "@/lib/parse"; // a bad date counts as blank, not a server error (audit round 2)

export async function GET(_req: NextRequest, {
 params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const rec = await requireRecordAccess("task", id);
  if ("error" in rec) return rec.error;
  const task = await prisma.task.findUnique({
    where: { id: Number(id) },
    include: {
      assigneeUser: { select: { id: true, name: true, email: true } },
      signoffUser: { select: { id: true, name: true, email: true } },
    },
  });
  if (!task) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(task);
}

export async function PUT(req: NextRequest, {
 params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const rec = await requireRecordAccess("task", id);
  if ("error" in rec) return rec.error;
  const body = await req.json().catch(() => ({}));

  const existing = await prisma.task.findUnique({ where: { id: Number(id) } });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const {
    title, description, taskListId, assigneeUserId, assigneeName,
    status, priority, dueDate, requiresSignoff, signoffUserId, signoffAt, repeat,
  } = body;

  const task = await prisma.task.update({
    where: { id: Number(id) },
    data: {
      title,
      description: description || null,
      taskListId: taskListId !== undefined ? (taskListId ? Number(taskListId) : null) : undefined,
      assigneeUserId: assigneeUserId ? Number(assigneeUserId) : null,
      assigneeName: assigneeName || null,
      status,
      priority,
      dueDate: (toDate(dueDate) ?? null),
      requiresSignoff: !!requiresSignoff,
      signoffUserId: signoffUserId ? Number(signoffUserId) : null,
      signoffAt: (toDate(signoffAt) ?? null),
      // Repeating (14 Dec 2026): left alone unless the form sends it ("" stops it repeating)
      ...(repeat !== undefined ? { repeat: cleanRepeat(repeat) } : {}),
      // Who ticked it done and when (phone apps stage 4: crew tick shared lists in the app too)
      ...(status === "done" && existing.status !== "done" ? { doneByName: session.user?.name ?? session.user?.email ?? null, doneAt: new Date(), doneByCrewId: null }
        : status && status !== "done" && existing.status === "done" ? { doneByName: null, doneAt: null, doneByCrewId: null } : {}),
    },
    include: {
      assigneeUser: { select: { id: true, name: true, email: true } },
      signoffUser: { select: { id: true, name: true, email: true } },
      production: { select: { id: true, name: true } },
    },
  });

  // Ticked done with sub-tasks still open, and asked to finish them too (14 Dec 2026)
  if (task.status === "done" && existing.status !== "done" && body.closeSubtasks === true)
    await prisma.task.updateMany({ where: { parentId: task.id, status: { not: "done" } }, data: { status: "done", doneByName: session.user?.name ?? session.user?.email ?? null, doneAt: new Date(), doneByCrewId: null } });

  // A repeating task ticked done: the next one is made (once)
  if (task.status === "done" && existing.status !== "done") await repeatIfDone(task.id).catch(e => console.error("[task repeat]", e));

  // Fire notification when status changes to awaiting_signoff
  if (
    status === "awaiting_signoff" &&
    existing.status !== "awaiting_signoff" &&
    task.signoffUserId
  ) {
    await notify([task.signoffUserId], { title: "Sign-off required", body: task.title, link: task.productionId ? `/productions/${task.productionId}?tab=tasks` : "/tasks", kind: "signoff_needed" });
  }

  // Fire notification when new assignee set
  const newAssigneeId = assigneeUserId ? Number(assigneeUserId) : null;
  if (newAssigneeId && newAssigneeId !== existing.assigneeUserId) {
    await notify([newAssigneeId], { title: "Task assigned to you", body: task.title, link: task.productionId ? `/productions/${task.productionId}?tab=tasks` : "/tasks", kind: "task_assigned" });
  }

  return NextResponse.json(task);
}

export async function DELETE(_req: NextRequest, {
 params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const rec = await requireRecordAccess("task", id);
  if ("error" in rec) return rec.error;
  await prisma.task.delete({ where: { id: Number(id) } });
  return NextResponse.json({ ok: true });
}
