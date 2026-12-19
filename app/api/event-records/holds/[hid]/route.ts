// Events stage 2.6: change a venue hold (its dates, or confirm or release it), or DELETE it: events lead, PMs, directors.
// A new end date sends a fresh reminder before it.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { eventsViewer } from "@/lib/events";
import { canEditEnquiries, enquiriesJson } from "@/lib/eventEnquiries";
import { readHold } from "@/lib/eventHoldInput";

async function load(hid: string) {
  const v = await eventsViewer();
  if ("error" in v) return v;
  if (!canEditEnquiries(v.eventsRole)) return { error: NextResponse.json({ error: "Only the events team can change venue holds" }, { status: 403 }) };
  const h = await prisma.eventVenueHold.findUnique({ where: { id: Number(hid) || 0 } });
  if (!h) return { error: NextResponse.json({ error: "Hold not found" }, { status: 404 }) };
  return { v, h };
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ hid: string }> }) {
  const got = await load((await params).hid);
  if ("error" in got) return got.error;
  const r = await readHold(((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>, true);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  const data = { ...r.data } as Record<string, unknown>;
  if ("expiresAt" in data && String(data.expiresAt) !== String(got.h.expiresAt)) data.remindedAt = null;
  await prisma.eventVenueHold.update({ where: { id: got.h.id }, data });
  return NextResponse.json({ ...(await enquiriesJson()), canEdit: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ hid: string }> }) {
  const got = await load((await params).hid);
  if ("error" in got) return got.error;
  await prisma.eventVenueHold.delete({ where: { id: got.h.id } });
  return NextResponse.json({ ...(await enquiriesJson()), canEdit: true });
}
