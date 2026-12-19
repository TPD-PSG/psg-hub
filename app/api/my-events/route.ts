// Events stage 4.2: the client's events. GET ?e=<id> picks one (else the next coming up): the list and that event.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { datesLine } from "@/lib/eventsCore";
import { clientEventJson, clientEventWhere, eventClientViewer } from "@/lib/eventClient";
import { londonToday } from "@/lib/today";

export async function GET(req: NextRequest) {
  const c = await eventClientViewer();
  if ("error" in c) return c.error;
  const list = await prisma.eventRecord.findMany({ where: clientEventWhere(c), select: { id: true, liveStart: true, liveEnd: true, production: { select: { name: true, startDate: true, endDate: true } } }, orderBy: { liveStart: "asc" }, take: 100 });
  const today = londonToday();
  const want = Number(new URL(req.url).searchParams.get("e"));
  const pick = list.find(e => e.id === want) ?? list.find(e => (e.production.endDate ?? e.liveEnd ?? e.liveStart ?? new Date(0)).toISOString().slice(0, 10) >= today) ?? list[list.length - 1];
  return NextResponse.json({
    me: { name: c.name, company: c.clientName },
    events: list.map(e => ({ id: e.id, name: e.production.name, dates: datesLine(e.production.startDate, e.liveStart, e.liveEnd, e.production.endDate) })),
    event: pick ? await clientEventJson(pick.id) : null,
  });
}
