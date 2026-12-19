// Events stage 2.1: change or remove a booking. One with a live PO can't be removed: cancel it instead
// (and the PO in Finance).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readBooking } from "@/lib/eventSuppliers";
import { bookingsReply, loadBooking } from "@/lib/eventBookingRoute";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string; bid: string }> }) {
  const { id, bid } = await params;
  const got = await loadBooking(id, bid);
  if ("error" in got) return got.error;
  const f = readBooking((await req.json().catch(() => ({}))) ?? {}, true);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  if (f.budgetLineId && !(await prisma.budgetLine.findFirst({ where: { id: f.budgetLineId, productionId: got.event.productionId }, select: { id: true } }))) return NextResponse.json({ error: "Choose one of this event's budget lines" }, { status: 400 });
  if (got.booking.purchaseOrderId && (f.supplierId !== undefined || f.supplierName !== undefined || f.amount !== undefined)) {
    const po = await prisma.purchaseOrder.findUnique({ where: { id: got.booking.purchaseOrderId }, select: { status: true, number: true } });
    if (po && po.status !== "cancelled") return NextResponse.json({ error: `PO ${po.number} is raised: change the supplier or price on the PO in Finance` }, { status: 409 });
  }
  if (f.supplierId) f.supplierName = null;
  await prisma.eventBooking.update({ where: { id: got.booking.id }, data: f });
  return bookingsReply(got.event.id, got.event.productionId);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string; bid: string }> }) {
  const { id, bid } = await params;
  const got = await loadBooking(id, bid);
  if ("error" in got) return got.error;
  if (got.booking.purchaseOrderId) {
    const po = await prisma.purchaseOrder.findUnique({ where: { id: got.booking.purchaseOrderId }, select: { status: true, number: true } });
    if (po && po.status !== "cancelled") return NextResponse.json({ error: `PO ${po.number} is raised for it: mark the booking cancelled instead, and cancel the PO in Finance` }, { status: 409 });
  }
  await prisma.eventBooking.delete({ where: { id: got.booking.id } });
  return bookingsReply(got.event.id, got.event.productionId);
}
