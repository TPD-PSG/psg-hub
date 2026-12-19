// Events stage 2.1: shared loading for one booking's routes (the event, the person's right to change it).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEvent } from "@/lib/events";
import { bookingsJson, canEditSuppliers } from "@/lib/eventSuppliers";

export async function loadBooking(id: string, bid: string) {
  const got = await requireEvent(id);
  if ("error" in got) return got;
  if (!canEditSuppliers(got.v.eventsRole)) return { error: NextResponse.json({ error: "Only the events team can change bookings" }, { status: 403 }) };
  const booking = await prisma.eventBooking.findFirst({ where: { id: Number(bid) || 0, eventRecordId: got.event.id }, include: { quotes: true } });
  if (!booking) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { ...got, booking };
}

export async function bookingsReply(eventId: number, productionId: number, status = 200) {
  return NextResponse.json({ ...(await bookingsJson(eventId, productionId)), canEdit: true }, { status });
}
