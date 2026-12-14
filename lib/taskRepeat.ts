// Making the next one of a repeating task when it's ticked done (14 Dec 2026), whichever way it was
// ticked: Tasks, a production's Tasks tab, a client's page or the phone apps. Made once only.
import { prisma } from "@/lib/prisma";
import { cleanRepeat, nextDue } from "@/lib/taskRepeatCore";

export async function repeatIfDone(taskId: number, now = new Date()): Promise<number | null> {
  const t = await prisma.task.findUnique({ where: { id: taskId } });
  const repeat = cleanRepeat(t?.repeat);
  if (!t || !repeat || t.status !== "done" || t.repeatedId) return null;
  return prisma.$transaction(async tx => {
    const next = await tx.task.create({ data: {
      title: t.title, description: t.description, productionId: t.productionId, taskListId: t.taskListId,
      assigneeUserId: t.assigneeUserId, assigneeName: t.assigneeName, status: "todo", priority: t.priority,
      dueDate: nextDue(t.dueDate, repeat, now), requiresSignoff: t.requiresSignoff, signoffUserId: t.signoffUserId,
      clientId: t.clientId, createdByUserId: t.createdByUserId, repeat,
    }, select: { id: true } });
    // Its sub-tasks come with it, open again, their dates moved on the same way (14 Dec 2026)
    const subs = await tx.task.findMany({ where: { parentId: t.id }, orderBy: { id: "asc" } });
    for (const s of subs) await tx.task.create({ data: {
      title: s.title, description: s.description, productionId: s.productionId, taskListId: s.taskListId, parentId: next.id,
      assigneeUserId: s.assigneeUserId, assigneeName: s.assigneeName, status: "todo", priority: s.priority,
      dueDate: s.dueDate ? nextDue(s.dueDate, repeat, now) : null, requiresSignoff: s.requiresSignoff, signoffUserId: s.signoffUserId,
      clientId: s.clientId, createdByUserId: s.createdByUserId,
    } });
    // Only if nobody else made it first (two ticks at once); otherwise undo this one
    const claimed = await tx.task.updateMany({ where: { id: t.id, repeatedId: null }, data: { repeatedId: next.id } });
    if (!claimed.count) { await tx.task.delete({ where: { id: next.id } }); return null; }
    return next.id;
  });
}
