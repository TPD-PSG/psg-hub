// Make a task from a note already on a client (13 Dec 2026). PSG staff. { title?, assigneeUserId?, dueDate? }
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { clientStaff } from "@/lib/clientAccess";
import { taskFromNote } from "@/lib/clientPage";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await clientStaff();
  if ("error" in a) return a.error;
  const n = await prisma.clientNote.findUnique({ where: { id: Number((await params).id) || 0 }, select: { id: true, clientId: true } });
  if (!n) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const t = await taskFromNote(n.clientId, n.id, await req.json().catch(() => ({})), a.userId);
  if ("error" in t) return NextResponse.json({ error: t.error }, { status: t.error === "Not found" ? 404 : 400 });
  return NextResponse.json(t, { status: 201 });
}
