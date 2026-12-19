// Events stage 5.3: one Claude draft. PUT { reviewed: true } marks it checked by a person (false puts it back to a
// draft); DELETE takes it off. Whoever can ask Claude on the event.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireEvent } from "@/lib/events";

type P = { params: Promise<{ id: string; did: string }> };
async function load(p: P["params"]) {
  const { id, did } = await p;
  const got = await requireEvent(id);
  if ("error" in got) return got;
  if (!got.v.eventsRole || got.v.eventsRole === "crew") return { error: NextResponse.json({ error: "Ask Claude is for the events team, Finance and directors" }, { status: 403 }) };
  const dr = await prisma.eventDraft.findFirst({ where: { id: Number(did) || 0, eventRecordId: got.event.id } });
  if (!dr) return { error: NextResponse.json({ error: "That draft isn't on this event" }, { status: 404 }) };
  return { ...got, dr };
}
const list = (eventId: number) => prisma.eventDraft.findMany({ where: { eventRecordId: eventId }, orderBy: { createdAt: "desc" }, take: 30 });

export async function PUT(req: NextRequest, { params }: P) {
  const got = await load(params);
  if ("error" in got) return got.error;
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const on = b.reviewed === true;
  await prisma.eventDraft.update({ where: { id: got.dr.id }, data: on ? { status: "reviewed", reviewedBy: (await auth())?.user?.name ?? "Someone", reviewedAt: new Date() } : { status: "draft", reviewedBy: null, reviewedAt: null } });
  return NextResponse.json({ drafts: await list(got.event.id) });
}

export async function DELETE(_req: NextRequest, { params }: P) {
  const got = await load(params);
  if ("error" in got) return got.error;
  await prisma.eventDraft.delete({ where: { id: got.dr.id } });
  return NextResponse.json({ drafts: await list(got.event.id) });
}
