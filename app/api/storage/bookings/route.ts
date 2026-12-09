// Storage, stage 2 (9 Dec 2026): every booking, and making one (staff with Storage). With ?options=1 the
// lists the booking form picks from: clients, won deals, productions and the rate card.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { storageViewer } from "@/lib/storageServer";
import { BOOKING_SELECT, bookingError, clashesFor, syncDeposits, nextBookingNumber, storageRates } from "@/lib/storageBookingServer";
import { parseBooking } from "@/lib/storageBookingCore";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  await syncDeposits();
  const bookings = await prisma.storageBooking.findMany({ select: BOOKING_SELECT, orderBy: [{ startDate: "desc" }, { id: "desc" }] });
  if (!req.nextUrl.searchParams.get("options")) return NextResponse.json({ bookings });
  const [clients, deals, productions, rates] = await Promise.all([
    prisma.client.findMany({ select: { id: true, name: true, billingEmail: true }, orderBy: { name: "asc" } }),
    prisma.opportunity.findMany({ where: { stage: "won" }, select: { id: true, title: true, clientId: true }, orderBy: { updatedAt: "desc" }, take: 200 }),
    prisma.production.findMany({ where: { archived: false }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    storageRates(),
  ]);
  return NextResponse.json({ bookings, options: { clients, deals, productions, rates } });
}

export async function POST(req: NextRequest) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  const me = Number(((await auth())?.user as { id?: string } | undefined)?.id) || null;
  try {
    const f = parseBooking((await req.json().catch(() => ({}))) as Record<string, unknown>, true);
    // From a won deal: its client unless one is chosen
    if (f.opportunityId) {
      const deal = await prisma.opportunity.findUnique({ where: { id: f.opportunityId }, select: { clientId: true } });
      if (!deal) return NextResponse.json({ error: "That deal has gone" }, { status: 404 });
      if (!f.clientId) f.clientId = deal.clientId;
    }
    const spaces = await prisma.storageSpace.findMany({ where: { id: { in: f.spaces!.map(s => s.spaceId) } }, select: { id: true, code: true, planned: true, outOfUse: true } });
    if (spaces.length !== f.spaces!.length) return NextResponse.json({ error: "A space on the booking has gone" }, { status: 404 });
    const bad = spaces.find(s => s.planned || s.outOfUse);
    if (bad) return NextResponse.json({ error: `${bad.code} is ${bad.planned ? "only a planned plot" : "out of use"}` }, { status: 400 });
    const rates = await storageRates();
    const clash = await clashesFor(spaces.map(s => s.id), { startDate: f.startDate!, endDate: null });
    const { spaces: sp, ...rest } = f;
    const b = await prisma.storageBooking.create({
      data: {
        ...rest, number: await nextBookingNumber(), status: "pencil", createdById: me, startDate: f.startDate!,
        minWeeks: f.minWeeks ?? rates.minWeeks, depositWeeks: f.depositWeeks ?? rates.depositWeeks, noticeWeeks: f.noticeWeeks ?? rates.noticeWeeks, staffRate: f.staffRate ?? rates.staffRate,
        spaces: { create: sp!.map(s => ({ spaceId: s.spaceId, weeklyRate: s.weeklyRate })) },
      },
      select: BOOKING_SELECT,
    });
    return NextResponse.json({ booking: b, warnings: [...clash.firm, ...clash.soft] }, { status: 201 });
  } catch (e) {
    if ((e as { code?: string })?.code === "P2002") return NextResponse.json({ error: "Try again: two bookings were numbered at once" }, { status: 409 });
    if ((e as { code?: string })?.code === "P2003") return NextResponse.json({ error: "Something chosen on the booking has gone" }, { status: 400 });
    return bookingError(e);
  }
}
