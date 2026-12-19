// Events stage 1.5: change, tick off or remove one checklist item.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEvent } from "@/lib/events";
import { canEditChecklist, checklistJson, readItem } from "@/lib/eventChecklist";

async function load(params: Promise<{ id: string; itemId: string }>) {
  const { id, itemId } = await params;
  const got = await requireEvent(id);
  if ("error" in got) return got;
  if (!canEditChecklist(got.v.eventsRole)) return { error: NextResponse.json({ error: "Only the events team can change the checklist" }, { status: 403 }) };
  const item = await prisma.eventChecklistItem.findFirst({ where: { id: Number(itemId) || 0, eventRecordId: got.event.id } });
  if (!item) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { ...got, item };
}
async function reply(eventId: number) {
  const e = await prisma.eventRecord.findUniqueOrThrow({ where: { id: eventId }, include: { production: { select: { startDate: true } } } });
  return NextResponse.json(await checklistJson(e));
}

/** { done: boolean } ticks it off or back on; weeks, title, who and dueDate change it. */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string; itemId: string }> }) {
  const got = await load(params);
  if ("error" in got) return got.error;
  const body = await req.json().catch(() => ({}));
  const f = readItem(body ?? {}, true);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  const done = typeof body?.done === "boolean" ? (body.done ? { doneAt: got.item.doneAt ?? new Date(), doneById: got.item.doneById ?? got.v.userId } : { doneAt: null, doneById: null }) : {};
  await prisma.eventChecklistItem.update({ where: { id: got.item.id }, data: { ...f, ...done } });
  return reply(got.event.id);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string; itemId: string }> }) {
  const got = await load(params);
  if ("error" in got) return got.error;
  await prisma.eventChecklistItem.delete({ where: { id: got.item.id } });
  return reply(got.event.id);
}
