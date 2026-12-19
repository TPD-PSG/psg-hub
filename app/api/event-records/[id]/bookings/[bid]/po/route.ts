// Events stage 2.1: raise the booking's PO — a normal purchase order on the event's production and budget
// line, sent to Finance, who approve it by their approval limits (Toby, 19 Dec 2026). Approved, it shows as a
// committed cost on the budget line; Finance send it to Sage as usual.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createPurchaseOrder } from "@/lib/purchaseOrders";
import { audit } from "@/lib/audit";
import { bookingsReply, loadBooking } from "@/lib/eventBookingRoute";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; bid: string }> }) {
  const { id, bid } = await params;
  const got = await loadBooking(id, bid);
  if ("error" in got) return got.error;
  const b = got.booking;
  if (b.purchaseOrderId) {
    const po = await prisma.purchaseOrder.findUnique({ where: { id: b.purchaseOrderId }, select: { status: true, number: true } });
    if (po && po.status !== "cancelled") return NextResponse.json({ error: `PO ${po.number} is already raised` }, { status: 409 });
  }
  if (b.status === "cancelled") return NextResponse.json({ error: "This booking is cancelled" }, { status: 400 });
  if (!b.supplierId && !b.supplierName) return NextResponse.json({ error: "Choose the supplier first" }, { status: 400 });
  if (!b.amount) return NextResponse.json({ error: "Add the price first" }, { status: 400 });
  const body = (await req.json().catch(() => ({}))) ?? {};
  const lineId = Number(body.budgetLineId ?? b.budgetLineId) || null;
  if (!lineId) return NextResponse.json({ error: "Choose the budget line it's costed to" }, { status: 400 });
  if (!(await prisma.budgetLine.findFirst({ where: { id: lineId, productionId: got.event.productionId }, select: { id: true } }))) return NextResponse.json({ error: "Choose one of this event's budget lines" }, { status: 400 });
  const po = await createPurchaseOrder({
    entityId: got.event.production.entityId, userId: got.v.userId, jobId: null, productionId: got.event.productionId, budgetLineId: lineId,
    supplierId: b.supplierId, supplierName: b.supplierId ? null : b.supplierName, notes: `${got.event.production.name}: ${b.what}`, submit: true,
    lines: [{ description: b.what, quantity: 1, unit: null, unitCost: b.amount, stockItemId: null, sortOrder: 0 }],
  });
  await prisma.eventBooking.update({ where: { id: b.id }, data: { purchaseOrderId: po.id, budgetLineId: lineId, status: "booked" } });
  await audit({ area: "productions", action: "event booking PO raised", targetType: "production", targetId: got.event.productionId, productionId: got.event.productionId, label: `${po.number} · ${b.what}` });
  return bookingsReply(got.event.id, got.event.productionId, 201);
}
