// Events stage 2.1: add a quote to compare on a booking.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bookingsReply, loadBooking } from "@/lib/eventBookingRoute";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; bid: string }> }) {
  const { id, bid } = await params;
  const got = await loadBooking(id, bid);
  if ("error" in got) return got.error;
  const body = (await req.json().catch(() => ({}))) ?? {};
  const amount = Number(body.amount);
  if (!(Number.isFinite(amount) && amount >= 0 && amount < 1e8)) return NextResponse.json({ error: "Give the quote's price in pounds" }, { status: 400 });
  const supplierId = Number(body.supplierId) || null;
  const supplierName = typeof body.supplierName === "string" && body.supplierName.trim() ? body.supplierName.trim().slice(0, 120) : null;
  if (!supplierId && !supplierName) return NextResponse.json({ error: "Say who the quote is from" }, { status: 400 });
  if (supplierId && !(await prisma.supplier.findUnique({ where: { id: supplierId }, select: { id: true } }))) return NextResponse.json({ error: "That supplier isn't in the Hub" }, { status: 400 });
  await prisma.eventBookingQuote.create({ data: { bookingId: got.booking.id, supplierId, supplierName: supplierId ? null : supplierName, amount, note: typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 500) : null } });
  return bookingsReply(got.event.id, got.event.productionId, 201);
}
