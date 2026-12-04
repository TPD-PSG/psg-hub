import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { requireRecordAccess } from "@/lib/access";
import { toDate } from "@/lib/parse"; // a bad date counts as blank, not a server error (audit round 2)
import { cleanBooking } from "@/lib/crewBooking";

export async function PUT(req: NextRequest, {
 params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const rec = await requireRecordAccess("productionCrew", id);
  if ("error" in rec) return rec.error;
  const body = await req.json().catch(() => ({}));
  // How they're booked: via PSG, through another company (named) or direct (5 Dec 2026)
  // (left as it is when the edit doesn't say)
  const booking = "bookedVia" in body ? cleanBooking(body) : {};
  if ("error" in booking) return NextResponse.json({ error: booking.error }, { status: 400 });
  const link = await prisma.productionCrew.update({
    where: { id: Number(id) },
    data: {
      role:      body.role || null,
      startDate: (toDate(body.startDate) ?? null),
      endDate:   (toDate(body.endDate) ?? null),
      dayRate:   body.dayRate ? Number(body.dayRate) : null,
      notes:     body.notes || null,
      ...booking,
    },
  });
  return NextResponse.json(link);
}

export async function DELETE(_: NextRequest, {
 params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const rec = await requireRecordAccess("productionCrew", id);
  if ("error" in rec) return rec.error;
  await prisma.productionCrew.delete({ where: { id: Number(id) } });
  return NextResponse.json({ ok: true });
}
