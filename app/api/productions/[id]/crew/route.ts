import { NextRequest, NextResponse } from "next/server";
import { missing } from "@/lib/required";
import { prisma } from "@/lib/prisma";
import { requireProductionAccess } from "@/lib/access";
import { toDate } from "@/lib/parse"; // a bad date counts as blank, not a server error (audit round 2)
import { END_BEFORE_START, sentOr, wrongWayRound } from "@/lib/dateOrder";
import { cleanBooking } from "@/lib/crewBooking";
import { productionCrewClash } from "@/lib/plannerServer";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id, "crew");
  if ("error" in access) return access.error;
  const body = await req.json().catch(() => ({}));
  // How they're booked: via PSG, through another company (named) or direct (5 Dec 2026)
  const booking = cleanBooking(body);
  if ("error" in booking) return NextResponse.json({ error: booking.error }, { status: 400 });
  const bad = missing(body, { crewId: "Pick a crew member" });
  if (bad) return bad;
  const backwards = wrongWayRound([[sentOr(body, "startDate"), sentOr(body, "endDate"), END_BEFORE_START]]);
  if (backwards) return backwards;
  const clash = await productionCrewClash(body, Number(body.crewId), Number(id)); // warn, then let them carry on (resource planning)
  if (clash) return clash;
  const link = await prisma.productionCrew.create({
    data: {
      productionId: Number(id),
      crewId:       Number(body.crewId),
      role:         body.role || null,
      startDate:    (toDate(body.startDate) ?? null),
      endDate:      (toDate(body.endDate) ?? null),
      dayRate:      body.dayRate ? Number(body.dayRate) : null,
      notes:        body.notes || null,
      ...booking,
    },
    include: { crew: { omit: { insuranceData: true, detailsToken: true } } },
  });
  return NextResponse.json(link, { status: 201 });
}
