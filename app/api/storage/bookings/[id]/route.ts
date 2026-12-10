// Storage, stage 2 (9 Dec 2026): one booking. Dates, spaces and money change only while it's a pencil or
// a quote (changing an accepted quote un-accepts it: send it again); notes and contact any time.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { storageViewer } from "@/lib/storageServer";
import { BOOKING_SELECT, bookingError, clashesFor, syncDeposits, storageRates } from "@/lib/storageBookingServer";
import { parseBooking } from "@/lib/storageBookingCore";
import { bookingCharges } from "@/lib/storageBillingServer";

export const dynamic = "force-dynamic";
const idOf = (s: string) => (/^\d+$/.test(s) ? Number(s) : null);

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  const id = idOf((await params).id);
  await syncDeposits();
  const b = id ? await prisma.storageBooking.findUnique({ where: { id }, select: { ...BOOKING_SELECT, quoteToken: true } }) : null;
  if (!b) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const [rates, clash] = await Promise.all([storageRates(), clashesFor(b.spaces.map(s => s.spaceId), { id: b.id, startDate: b.startDate, endDate: b.endDate })]);
  return NextResponse.json({ booking: b, rates, canEdit: v.canEdit, charges: await bookingCharges(b.id), clashes: ["cancelled", "ended"].includes(b.status) ? [] : [...clash.firm, ...clash.soft] });
}

const MONEY = ["startDate", "minWeeks", "discountPct", "depositWeeks", "noticeWeeks", "staffRate", "unloadStaff", "unloadHours", "loadOutStaff", "loadOutHours", "spaces", "clientId", "opportunityId", "billTo"] as const;

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  const id = idOf((await params).id);
  const b = id ? await prisma.storageBooking.findUnique({ where: { id }, select: { id: true, status: true, acceptedAt: true } }) : null;
  if (!b) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const f = parseBooking(body, false);
    const touchesMoney = MONEY.some(k => body[k] !== undefined);
    if (touchesMoney && !["pencil", "quote"].includes(b.status)) {
      return NextResponse.json({ error: "Dates, spaces and charges are fixed once it's confirmed. Use Extend, or cancel and book again." }, { status: 400 });
    }
    if (f.spaces) {
      const spaces = await prisma.storageSpace.findMany({ where: { id: { in: f.spaces.map(s => s.spaceId) } }, select: { id: true, code: true, planned: true, outOfUse: true } });
      if (spaces.length !== f.spaces.length) return NextResponse.json({ error: "A space on the booking has gone" }, { status: 404 });
      const bad = spaces.find(s => s.planned || s.outOfUse);
      if (bad) return NextResponse.json({ error: `${bad.code} is ${bad.planned ? "only a planned plot" : "out of use"}` }, { status: 400 });
    }
    const { spaces, ...rest } = f;
    const data = Object.fromEntries(Object.entries(rest).filter(([, x]) => x !== undefined));
    await prisma.$transaction([
      prisma.storageBooking.update({ where: { id: b.id }, data: { ...data, ...(touchesMoney && b.acceptedAt ? { acceptedAt: null, acceptedBy: null } : {}) } }),
      ...(spaces ? [prisma.storageBookingSpace.deleteMany({ where: { bookingId: b.id } }), prisma.storageBookingSpace.createMany({ data: spaces.map(s => ({ bookingId: b.id, ...s })) })] : []),
    ]);
    const fresh = (await prisma.storageBooking.findUnique({ where: { id: b.id }, select: { ...BOOKING_SELECT, quoteToken: true } }))!;
    const clash = await clashesFor(fresh.spaces.map(s => s.spaceId), { id: fresh.id, startDate: fresh.startDate, endDate: fresh.endDate });
    return NextResponse.json({ booking: fresh, rates: await storageRates(), clashes: [...clash.firm, ...clash.soft], unaccepted: touchesMoney && !!b.acceptedAt });
  } catch (e) {
    if ((e as { code?: string })?.code === "P2003") return NextResponse.json({ error: "Something chosen on the booking has gone" }, { status: 400 });
    return bookingError(e);
  }
}
