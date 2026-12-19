// Events stage 1.5: Set up › Templates. Everyone in the events team sees them; the events lead and
// directors change them. Changing a template doesn't change checklists already on events.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { eventsViewer } from "@/lib/events";
import { canEditTemplates, readTemplate, templateOut } from "@/lib/eventChecklist";

export async function GET() {
  const v = await eventsViewer();
  if ("error" in v) return v.error;
  const list = await prisma.eventChecklistTemplate.findMany({ orderBy: [{ name: "asc" }] });
  return NextResponse.json({ templates: list.map(templateOut), canEdit: canEditTemplates(v.eventsRole) });
}

export async function POST(req: NextRequest) {
  const v = await eventsViewer();
  if ("error" in v) return v.error;
  if (!canEditTemplates(v.eventsRole)) return NextResponse.json({ error: "Only an events lead or a director can change templates" }, { status: 403 });
  const f = readTemplate((await req.json().catch(() => ({}))) ?? {});
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  const t = await prisma.eventChecklistTemplate.create({ data: f });
  return NextResponse.json(templateOut(t), { status: 201 });
}
