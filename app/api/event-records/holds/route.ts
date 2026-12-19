// Events stage 2.6: hold a venue for an enquiry or event, with when the hold ends: events lead, PMs, directors.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { eventsViewer } from "@/lib/events";
import { canEditEnquiries, enquiriesJson } from "@/lib/eventEnquiries";
import { readHold } from "@/lib/eventHoldInput";

export async function POST(req: NextRequest) {
  const v = await eventsViewer();
  if ("error" in v) return v.error;
  if (!canEditEnquiries(v.eventsRole)) return NextResponse.json({ error: "Only the events team can hold venues" }, { status: 403 });
  const h = await readHold(((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>, false);
  if ("error" in h) return NextResponse.json({ error: h.error }, { status: 400 });
  await prisma.eventVenueHold.create({ data: { ...(h.data as { venueName: string; forWhat: string }), createdById: v.userId } });
  return NextResponse.json({ ...(await enquiriesJson()), canEdit: true }, { status: 201 });
}
