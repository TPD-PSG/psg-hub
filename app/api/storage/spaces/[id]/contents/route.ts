// Storage, stage 4 (9 Dec 2026): a space's page: what's in it now, the booking it's on, and the moves.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { storageViewer } from "@/lib/storageServer";
import { FIRM } from "@/lib/storageBookingCore";
import { ITEM_SELECT, MOVE_SELECT } from "@/lib/storageItemsServer";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  const id = Number((await params).id);
  const space = Number.isInteger(id) ? await prisma.storageSpace.findUnique({ where: { id }, select: { id: true, code: true, kind: true, stackedOnId: true, planned: true, outOfUse: true, outOfUseReason: true, notes: true, onTop: { select: { id: true, code: true } }, stackedOn: { select: { id: true, code: true } } } }) : null;
  if (!space) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const links = await prisma.storageBookingSpace.findMany({
    where: { spaceId: id, booking: { status: { in: FIRM } } },
    select: { weeklyRate: true, booking: { select: { id: true, number: true, status: true, startDate: true, minWeeks: true, noticeWeeks: true, depositWeeks: true, depositClearedAt: true, endDate: true, discountPct: true, client: { select: { id: true, name: true } }, contactName: true, logoAt: true, production: { select: { id: true, name: true, logoUrl: true } } } } },
    orderBy: { booking: { startDate: "asc" } },
  });
  const ids = links.map(l => l.booking.id);
  const [items, moves] = await Promise.all([
    prisma.storageItem.findMany({ where: { spaceId: id, status: "in" }, select: ITEM_SELECT, orderBy: { code: "asc" } }),
    prisma.storageMove.findMany({ where: { bookingId: { in: ids } }, select: { ...MOVE_SELECT, booking: { select: { number: true } } }, orderBy: [{ date: "desc" }, { id: "desc" }], take: 30 }),
  ]);
  return NextResponse.json({ space, bookings: links, items, moves });
}
