import { myCompanyLimit, optionalProductionWhere } from "@/lib/companyScope";
import { NextRequest, NextResponse } from "next/server";
import { missing } from "@/lib/required";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { auth } from "@/auth";
import { requireProductionAccess, requireRecordAccess } from "@/lib/access";
import { cleanRepeat } from "@/lib/taskRepeatCore";
import { toDate } from "@/lib/parse"; // a bad date counts as blank, not a server error (audit round 2)

const SUBTASK_SELECT = {
  id: true, title: true, description: true, status: true, priority: true, dueDate: true, parentId: true,
  assigneeUserId: true, assigneeName: true, assigneeUser: { select: { id: true, name: true, avatarUrl: true } },
  requiresSignoff: true, signoffUserId: true, signoffAt: true, doneByName: true, doneAt: true,
} as const;

export async function GET(req: NextRequest) {
  const session = await auth();
  const role = (session?.user as { role?: string } | undefined)?.role ?? "member";
  const userId = (session?.user as { id?: string } | undefined)?.id ? Number((session!.user as { id?: string }).id) : null;

  const { searchParams } = new URL(req.url);
  const productionId = searchParams.get("productionId");
  const companyWide = searchParams.get("companyWide");
  const assigneeId = searchParams.get("assigneeId");

  const taskListId = searchParams.get("taskListId");
  const signoffUserId = searchParams.get("signoffUserId");
  const statusFilter = searchParams.get("status");
  const myTasks = searchParams.get("myTasks");

  const where: Record<string, unknown> = {};
  if (productionId) where.productionId = Number(productionId);
  // companyWide=1: show only tasks with no production (admin unlinked to-dos)
  if (companyWide === "1" && role === "admin" && !myTasks) where.productionId = null;
  if (assigneeId) where.assigneeUserId = Number(assigneeId);
  if (signoffUserId) where.signoffUserId = Number(signoffUserId);
  if (statusFilter) where.status = statusFilter;
  if (taskListId === "null") where.taskListId = null;
  else if (taskListId) where.taskListId = Number(taskListId);

  // myTasks=1 or non-admins: only show tasks the user is involved in
  if ((myTasks === "1" || role !== "admin") && userId) {
    where.OR = [
      { assigneeUserId: userId },
      { createdByUserId: userId },
      { signoffUserId: userId },
    ];
    // On a production's Tasks tab, tasks nobody has been given yet are shown to everyone who can open
    // the production, so anyone on the team can take one (roadmap idea, 1 Dec 2026). PSG staff only:
    // clients and freelancers don't see the team's free to-dos (round 4 audit)
    if (productionId && !myTasks && (role === "admin" || role === "member") && !("error" in await requireProductionAccess(productionId, "tasks"))) {
      (where.OR as unknown[]).push({ assigneeUserId: null, assigneeName: null });
    }
  }

  // Companies they can see: tasks on another company's production are left out
  const limit = await myCompanyLimit();
  if (limit) where.AND = [optionalProductionWhere(limit)];
  const tasks = await prisma.task.findMany({
    where,
    include: {
      assigneeUser: { select: { id: true, name: true, email: true, avatarUrl: true } },
      signoffUser: { select: { id: true, name: true, email: true, avatarUrl: true } },
      createdByUser: { select: { id: true, name: true, avatarUrl: true } },
      production: { select: { id: true, name: true } },
      meeting: { select: { id: true, title: true, meetingDate: true } },
      client: { select: { id: true, name: true } }, // from a client's notes (13 Dec 2026)
      // Sub-tasks (14 Dec 2026): shown inside their task; a sub-task shows the task it's part of
      subtasks: { select: SUBTASK_SELECT, orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
      parent: { select: { id: true, title: true } },
    },
    orderBy: [{ status: "asc" }, { dueDate: "asc" }, { createdAt: "desc" }],
  });
  return NextResponse.json(tasks);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const bad = missing(body, { title: "Give the task a title" });
  if (bad) return bad;
  // A sub-task (14 Dec 2026): goes where its task is (show, list, client); one level deep only
  let parent: { id: number; parentId: number | null; productionId: number | null; taskListId: number | null; clientId: number | null } | null = null;
  if (body.parentId) {
    const rec = await requireRecordAccess("task", String(body.parentId));
    if ("error" in rec) return rec.error;
    parent = await prisma.task.findUnique({ where: { id: Number(body.parentId) }, select: { id: true, parentId: true, productionId: true, taskListId: true, clientId: true } });
    if (!parent) return NextResponse.json({ error: "That task has gone" }, { status: 404 });
    if (parent.parentId) return NextResponse.json({ error: "A sub-task can't have sub-tasks of its own" }, { status: 400 });
    body.productionId = parent.productionId; body.taskListId = parent.taskListId;
  }
  if (body.productionId) {
    const access = await requireProductionAccess(body.productionId, "tasks");
    if ("error" in access) return access.error;
  }
  body.createdByUserId = Number((session.user as { id?: string }).id);
  const {
    title, description, productionId, taskListId, assigneeUserId, assigneeName,
    status, priority, dueDate, requiresSignoff, signoffUserId, createdByUserId, repeat,
  } = body;

  const task = await prisma.task.create({
    data: {
      title,
      description: description || null,
      productionId: productionId ? Number(productionId) : null,
      taskListId: taskListId ? Number(taskListId) : null,
      assigneeUserId: assigneeUserId ? Number(assigneeUserId) : null,
      assigneeName: assigneeName || null,
      status: status || "todo",
      priority: priority || "medium",
      dueDate: (toDate(dueDate) ?? null),
      requiresSignoff: !!requiresSignoff,
      signoffUserId: signoffUserId ? Number(signoffUserId) : null,
      createdByUserId: createdByUserId ? Number(createdByUserId) : null,
      repeat: parent ? null : cleanRepeat(repeat), // a sub-task repeats with its task
      parentId: parent?.id ?? null,
      clientId: parent?.clientId ?? null,
    },
    include: {
      assigneeUser: { select: { id: true, name: true, email: true, avatarUrl: true } },
      signoffUser: { select: { id: true, name: true, email: true, avatarUrl: true } },
    },
  });

  // Notify assignee
  if (task.assigneeUserId) {
    await notify([task.assigneeUserId], { title: "New task assigned to you", body: task.title, link: productionId ? `/productions/${productionId}?tab=tasks` : "/tasks", kind: "task_assigned" });
  }

  // Notify sign-off person if task already awaiting sign-off
  if (task.requiresSignoff && task.signoffUserId && task.status === "awaiting_signoff") {
    await notify([task.signoffUserId], { title: "Sign-off required", body: task.title, link: productionId ? `/productions/${productionId}?tab=tasks` : "/tasks", kind: "signoff_needed" });
  }

  return NextResponse.json(task, { status: 201 });
}
