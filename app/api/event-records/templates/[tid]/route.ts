// Events stage 1.5: change or remove a checklist template (events lead or director).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { eventsViewer } from "@/lib/events";
import { canEditTemplates, readTemplate, templateOut } from "@/lib/eventChecklist";

async function load(params: Promise<{ tid: string }>) {
  const v = await eventsViewer();
  if ("error" in v) return v;
  if (!canEditTemplates(v.eventsRole)) return { error: NextResponse.json({ error: "Only an events lead or a director can change templates" }, { status: 403 }) };
  const t = await prisma.eventChecklistTemplate.findUnique({ where: { id: Number((await params).tid) || 0 } });
  if (!t) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { v, t };
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ tid: string }> }) {
  const got = await load(params);
  if ("error" in got) return got.error;
  const f = readTemplate((await req.json().catch(() => ({}))) ?? {});
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  return NextResponse.json(templateOut(await prisma.eventChecklistTemplate.update({ where: { id: got.t.id }, data: f })));
}

/** Removing a template leaves the checklists made from it as they are. */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ tid: string }> }) {
  const got = await load(params);
  if ("error" in got) return got.error;
  await prisma.eventChecklistTemplate.delete({ where: { id: got.t.id } });
  return NextResponse.json({ ok: true });
}
