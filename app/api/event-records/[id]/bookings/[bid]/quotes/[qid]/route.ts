// Events stage 2.1: choose a quote (it sets the booking's supplier and price, and books it) or remove one.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bookingsReply, loadBooking } from "@/lib/eventBookingRoute";

export async function PUT(_req: NextRequest, { params }: { params: Promise<{ id: string; bid: string; qid: string }> }) {
  const { id, bid, qid } = await params;
  const got = await loadBooking(id, bid);
  if ("error" in got) return got.error;
  const q = got.booking.quotes.find(x => x.id === Number(qid));
  if (!q) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (got.booking.purchaseOrderId) {
    const po = await prisma.purchaseOrder.findUnique({ where: { id: got.booking.purchaseOrderId }, select: { status: true, number: true } });
    if (po && po.status !== "cancelled") return NextResponse.json({ error: `PO ${po.number} is already raised for this booking` }, { status: 409 });
  }
  await prisma.$transaction([
    prisma.eventBookingQuote.updateMany({ where: { bookingId: got.booking.id }, data: { chosen: false } }),
    prisma.eventBookingQuote.update({ where: { id: q.id }, data: { chosen: true } }),
    prisma.eventBooking.update({ where: { id: got.booking.id }, data: { supplierId: q.supplierId, supplierName: q.supplierId ? null : q.supplierName, amount: q.amount, status: "booked" } }),
  ]);
  return bookingsReply(got.event.id, got.event.productionId);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string; bid: string; qid: string }> }) {
  const { id, bid, qid } = await params;
  const got = await loadBooking(id, bid);
  if ("error" in got) return got.error;
  const q = got.booking.quotes.find(x => x.id === Number(qid));
  if (!q) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await prisma.eventBookingQuote.delete({ where: { id: q.id } });
  return bookingsReply(got.event.id, got.event.productionId);
}
