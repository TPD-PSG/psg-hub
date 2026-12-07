import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { requireRecordAccess } from "@/lib/access";
import { toDate } from "@/lib/parse"; // a bad date counts as blank, not a server error (audit round 2)
import { END_BEFORE_START, sentOr, wrongWayRound } from "@/lib/dateOrder";
import { cleanBooking } from "@/lib/crewBooking";
import { productionCrewClash } from "@/lib/plannerServer";
import { parseRun, runSpan } from "@/lib/crewRun";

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
  const backwards = wrongWayRound([[sentOr(body, "startDate"), sentOr(body, "endDate"), END_BEFORE_START]]);
  if (backwards) return backwards;
  const booking = "bookedVia" in body ? cleanBooking(body) : {};
  if ("error" in booking) return NextResponse.json({ error: booking.error }, { status: 400 });
  const cur = await prisma.productionCrew.findUnique({ where: { id: Number(id) }, select: { crewId: true, productionId: true, runDays: true, crewOffer: { select: { id: true } } } });
  if (cur && !cur.crewOffer) { // a booked crew job's line is checked when it's booked
    const clash = await productionCrewClash(body, cur.crewId, cur.productionId, Number(id), cur.runDays); // warn, then let them carry on (resource planning)
    if (clash) return clash;
  }
  // A line from a staffing coster keeps the coster's days: its dates follow them, not the form (round 4 audit)
  const span = cur?.runDays ? runSpan(parseRun(cur.runDays) ?? []) : null;
  const link = await prisma.productionCrew.update({
    where: { id: Number(id) },
    data: {
      role:      body.role || null,
      startDate: span ? new Date(`${span.first}T00:00:00Z`) : (toDate(body.startDate) ?? null),
      endDate:   span ? new Date(`${span.last}T00:00:00Z`) : (toDate(body.endDate) ?? null),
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
