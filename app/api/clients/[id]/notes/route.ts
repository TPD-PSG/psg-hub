// A client's notes (13 Dec 2026): calls, emails, meetings and plain notes. PSG staff.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { clientStaff } from "@/lib/clientAccess";
import { clientNotes, taskFromNote } from "@/lib/clientPage";
import { NOTE_KINDS } from "@/lib/clientSummaryCore";
import { toDate } from "@/lib/parse";

const idOf = async (p: Promise<{ id: string }>) => { const n = Number((await p).id); return Number.isInteger(n) && n > 0 ? n : 0; };

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await clientStaff();
  if ("error" in a) return a.error;
  return NextResponse.json(await clientNotes(await idOf(params)));
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await clientStaff();
  if ("error" in a) return a.error;
  const clientId = await idOf(params);
  if (!clientId || !(await prisma.client.count({ where: { id: clientId } }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text) return NextResponse.json({ error: "Say what happened" }, { status: 400 });
  const kind = NOTE_KINDS.some(k => k.key === body.kind) ? body.kind : "note";
  const at = toDate(body.at);
  const note = await prisma.clientNote.create({
    data: { clientId, kind, text: text.slice(0, 4000), userId: a.userId, ...(at && at <= new Date() ? { at } : {}) },
    include: { user: { select: { id: true, name: true } } },
  });
  // A task from the note (13 Dec 2026): { task: { title, assigneeUserId, dueDate } }
  const task = body.task && typeof body.task === "object" ? await taskFromNote(clientId, note.id, body.task, a.userId) : null;
  if (task && "error" in task) return NextResponse.json({ ...note, taskError: task.error }, { status: 201 });
  return NextResponse.json({ ...note, task }, { status: 201 });
}
