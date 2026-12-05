// One meeting poll template (stage 4): change or delete it. Your own, or (admins) a shared one.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { askViewer } from "@/lib/askData";
import { canEditTemplate, templateData } from "@/lib/meetingPolls";

async function find(params: Promise<{ tid: string }>) {
  const v = await askViewer();
  if (!v) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const id = Number((await params).tid);
  const t = Number.isInteger(id) ? await prisma.meetingPollTemplate.findUnique({ where: { id } }) : null;
  if (!t || (t.ownerId != null && t.ownerId !== v.userId && v.role !== "admin")) return { error: NextResponse.json({ error: "Template not found" }, { status: 404 }) };
  if (!canEditTemplate(t, v)) return { error: NextResponse.json({ error: "Only admins can change the shared templates" }, { status: 403 }) };
  return { t };
}

export async function PATCH(req: Request, { params }: { params: Promise<{ tid: string }> }) {
  const f = await find(params);
  if ("error" in f) return f.error;
  const data = templateData(await req.json().catch(() => ({})));
  if (!data.title) return NextResponse.json({ error: "Give the template a name" }, { status: 400 });
  await prisma.meetingPollTemplate.update({ where: { id: f.t.id }, data });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ tid: string }> }) {
  const f = await find(params);
  if ("error" in f) return f.error;
  await prisma.meetingPollTemplate.delete({ where: { id: f.t.id } });
  return NextResponse.json({ ok: true });
}
