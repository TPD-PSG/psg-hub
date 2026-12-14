// Tick a client's task done (or not) from the client's page (13 Dec 2026). PSG staff.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { clientStaff } from "@/lib/clientAccess";
import { repeatIfDone } from "@/lib/taskRepeat";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string; taskId: string }> }) {
  const a = await clientStaff();
  if ("error" in a) return a.error;
  const { id, taskId } = await params;
  const t = await prisma.task.findFirst({ where: { id: Number(taskId) || 0, clientId: Number(id) || 0 }, select: { id: true, status: true } });
  if (!t) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const done = (await req.json().catch(() => ({}))).done === true;
  const who = (await auth())?.user;
  await prisma.task.update({
    where: { id: t.id },
    data: done ? { status: "done", doneAt: new Date(), doneByName: who?.name ?? who?.email ?? null, doneByCrewId: null } : { status: "todo", doneAt: null, doneByName: null },
  });
  if (done && t.status !== "done") await repeatIfDone(t.id).catch(() => null); // a repeating task: the next one (14 Dec 2026)
  return NextResponse.json({ ok: true });
}
