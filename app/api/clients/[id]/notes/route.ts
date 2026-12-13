// A client's notes (13 Dec 2026): calls, emails, meetings and plain notes. PSG staff.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { clientStaff } from "@/lib/clientAccess";
import { clientNotes } from "@/lib/clientPage";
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
  return NextResponse.json(note, { status: 201 });
}
