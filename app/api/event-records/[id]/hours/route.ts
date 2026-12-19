// Events stage 3.4: crew hours on an event. GET ?day= (default today); POST { clockId, kind: tea | meal } marks a
// break taken now; DELETE ?break= takes one off. The events lead, PMs and directors.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEvent } from "@/lib/events";
import { canEditOnDay } from "@/lib/eventOnDay";
import { hoursJson } from "@/lib/eventHours";
import { londonToday } from "@/lib/today";

const okDay = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);

async function load(id: string) {
  const got = await requireEvent(id);
  if ("error" in got) return got;
  if (!canEditOnDay(got.v.eventsRole)) return { error: NextResponse.json({ error: "Crew hours are for the events lead, PMs and directors" }, { status: 403 }) };
  return got;
}
/** A clock-in on one of this event's crew bookings. */
const clockOn = (clockId: number, productionId: number) => prisma.crewClock.findFirst({ where: { id: clockId, pick: { plan: { productionId } } }, select: { id: true, date: true, outAt: true } });

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await load((await params).id);
  if ("error" in got) return got.error;
  const day = new URL(req.url).searchParams.get("day");
  return NextResponse.json(await hoursJson(got.event.id, okDay(day) ? day : londonToday()));
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await load((await params).id);
  if ("error" in got) return got.error;
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  if (b.kind !== "tea" && b.kind !== "meal") return NextResponse.json({ error: "A tea or a meal break?" }, { status: 400 });
  const c = await clockOn(Number(b.clockId) || 0, got.event.productionId);
  if (!c) return NextResponse.json({ error: "That sign-in isn't on this event" }, { status: 404 });
  if (c.outAt) return NextResponse.json({ error: "They've signed out" }, { status: 400 });
  await prisma.eventCrewBreak.create({ data: { clockId: c.id, kind: b.kind, byId: got.v.userId } });
  return NextResponse.json(await hoursJson(got.event.id, c.date), { status: 201 });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await load((await params).id);
  if ("error" in got) return got.error;
  const br = await prisma.eventCrewBreak.findUnique({ where: { id: Number(new URL(req.url).searchParams.get("break")) || 0 } });
  const c = br ? await clockOn(br.clockId, got.event.productionId) : null;
  if (!br || !c) return NextResponse.json({ error: "No such break" }, { status: 404 });
  await prisma.eventCrewBreak.delete({ where: { id: br.id } });
  return NextResponse.json(await hoursJson(got.event.id, c.date));
}
