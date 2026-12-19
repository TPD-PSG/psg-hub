// Events stage 2.6: one enquiry. PUT { action: "seen" } (anyone on the events team opening it), { action: "close" |
// "reopen" } or { eventRecordId } once its event is set up (events lead, PMs, directors).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { eventsViewer } from "@/lib/events";
import { canEditEnquiries, enquiriesJson } from "@/lib/eventEnquiries";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ eid: string }> }) {
  const v = await eventsViewer();
  if ("error" in v) return v.error;
  if (v.eventsRole === "crew") return NextResponse.json({ error: "Enquiries are for the events team" }, { status: 403 });
  const e = await prisma.eventEnquiry.findUnique({ where: { id: Number((await params).eid) || 0 } });
  if (!e) return NextResponse.json({ error: "Enquiry not found" }, { status: 404 });
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  if (b.action === "seen") {
    if (!e.seenAt) await prisma.eventEnquiry.update({ where: { id: e.id }, data: { seenAt: new Date() } });
  } else {
    if (!canEditEnquiries(v.eventsRole)) return NextResponse.json({ error: "Only the events team can change enquiries" }, { status: 403 });
    if (b.action === "close") await prisma.eventEnquiry.update({ where: { id: e.id }, data: { closedAt: new Date(), seenAt: e.seenAt ?? new Date() } });
    else if (b.action === "reopen") await prisma.eventEnquiry.update({ where: { id: e.id }, data: { closedAt: null } });
    else if (b.eventRecordId !== undefined) {
      const ev = await prisma.eventRecord.findUnique({ where: { id: Number(b.eventRecordId) || 0 }, select: { id: true } });
      if (!ev) return NextResponse.json({ error: "That event wasn't found" }, { status: 400 });
      await prisma.eventEnquiry.update({ where: { id: e.id }, data: { eventRecordId: ev.id } });
    } else return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
  }
  return NextResponse.json({ ...(await enquiriesJson()), canEdit: canEditEnquiries(v.eventsRole) });
}
