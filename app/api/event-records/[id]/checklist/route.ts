// Events stage 1.5: an event's countdown checklist. GET for everyone who sees the section; changes by the
// events team on the event (not Finance, who only look, and not crew, who don't see it).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEvent } from "@/lib/events";
import { roleSees } from "@/lib/eventsCore";
import { eventsRules } from "@/lib/eventSettings";
import { applyTemplate, canEditChecklist, checklistJson, readItem } from "@/lib/eventChecklist";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await requireEvent((await params).id);
  if ("error" in got) return got.error;
  if (!roleSees(got.v.eventsRole, "checklist", await eventsRules())) return NextResponse.json({ error: "The checklist isn't part of your events role" }, { status: 403 });
  return NextResponse.json(await checklistJson(got.event));
}

/** Add an item ({ weeks, title, who }), or a template's items ({ templateId }). */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await requireEvent((await params).id);
  if ("error" in got) return got.error;
  if (!canEditChecklist(got.v.eventsRole)) return NextResponse.json({ error: "Only the events team can change the checklist" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  if (body?.templateId !== undefined) {
    const added = await applyTemplate(got.event.id, Number(body.templateId));
    if (added === null) return NextResponse.json({ error: "That template isn't there any more" }, { status: 404 });
  } else {
    const f = readItem(body ?? {}, false);
    if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
    const last = await prisma.eventChecklistItem.aggregate({ where: { eventRecordId: got.event.id }, _max: { sortOrder: true } });
    await prisma.eventChecklistItem.create({ data: { eventRecordId: got.event.id, weeks: f.weeks!, title: f.title!, who: f.who ?? null, dueDate: f.dueDate ?? null, sortOrder: (last._max.sortOrder ?? 0) + 1 } });
  }
  const again = await prisma.eventRecord.findUniqueOrThrow({ where: { id: got.event.id }, include: { production: { select: { startDate: true } } } });
  return NextResponse.json(await checklistJson(again), { status: 201 });
}
