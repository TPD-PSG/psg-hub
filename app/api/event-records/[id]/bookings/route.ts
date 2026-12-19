// Events stage 2.1: an event's supplier bookings (Suppliers and kit). GET for those who see the section;
// changes by the events lead, PM and directors.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEvent } from "@/lib/events";
import { roleSees } from "@/lib/eventsCore";
import { eventsRules } from "@/lib/eventSettings";
import { bookingsJson, canEditSuppliers, readBooking } from "@/lib/eventSuppliers";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await requireEvent((await params).id);
  if ("error" in got) return got.error;
  if (!roleSees(got.v.eventsRole, "suppliers", await eventsRules())) return NextResponse.json({ error: "Suppliers and kit isn't part of your events role" }, { status: 403 });
  return NextResponse.json({ ...(await bookingsJson(got.event.id, got.event.productionId)), canEdit: canEditSuppliers(got.v.eventsRole) });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await requireEvent((await params).id);
  if ("error" in got) return got.error;
  if (!canEditSuppliers(got.v.eventsRole)) return NextResponse.json({ error: "Only the events team can book suppliers" }, { status: 403 });
  const f = readBooking((await req.json().catch(() => ({}))) ?? {}, false);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  if (f.budgetLineId && !(await prisma.budgetLine.findFirst({ where: { id: f.budgetLineId, productionId: got.event.productionId }, select: { id: true } }))) return NextResponse.json({ error: "Choose one of this event's budget lines" }, { status: 400 });
  await prisma.eventBooking.create({ data: { eventRecordId: got.event.id, what: f.what!, supplierId: f.supplierId ?? null, supplierName: f.supplierId ? null : f.supplierName ?? null, arriveAt: f.arriveAt ?? null, leaveAt: f.leaveAt ?? null, amount: f.amount ?? null, status: f.status ?? "to_book", budgetLineId: f.budgetLineId ?? null, notes: f.notes ?? null } });
  return NextResponse.json({ ...(await bookingsJson(got.event.id, got.event.productionId)), canEdit: true }, { status: 201 });
}
