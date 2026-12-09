// Venue fit check part 2 (9 Dec 2026): each venue on the tour against the show's needs.
// GET: every tour stop's venue. ?venueId=: one venue (the quick check when adding a stop).
// Anyone who can open the production; venue sizes are read-only here.
import { NextResponse } from "next/server";
import { requireProductionAccess } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { checkVenue } from "@/lib/fitCheckCore";

const SIZES = {
  detail: { select: { stageWidthMm: true, stageDepthMm: true, prosWidthMm: true, prosHeightMm: true, wingLeftMm: true, wingRightMm: true, gridHeightMm: true, flyingSystem: true, flyBars: true, flyBarLengthMm: true, flyBarLimitKg: true } },
  dropOff: { select: { doorWidthMm: true, doorHeightMm: true, lengthLimitMm: true, heightLimitMm: true, weightLimitKg: true, bays: true } },
} as const;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id);
  if ("error" in access) return access.error;
  const productionId = Number(id);
  const needs = await prisma.productionFitNeeds.findUnique({ where: { productionId } });

  const one = new URL(req.url).searchParams.get("venueId");
  if (one !== null) {
    const venueId = Number(one);
    if (!Number.isInteger(venueId) || venueId <= 0) return NextResponse.json({ error: "Pick a venue" }, { status: 400 });
    const v = await prisma.venue.findUnique({ where: { id: venueId }, select: { id: true, name: true, ...SIZES } });
    if (!v) return NextResponse.json({ error: "Venue not found" }, { status: 404 });
    return NextResponse.json({ hasNeeds: !!needs, venue: { id: v.id, name: v.name, ...checkVenue(needs, v) } });
  }

  const stops = await prisma.tourStop.findMany({
    where: { productionId },
    select: { id: true, venue: { select: { id: true, name: true, ...SIZES } } },
  });
  return NextResponse.json({
    hasNeeds: !!needs,
    stops: stops.map(s => ({ stopId: s.id, venueId: s.venue.id, venueName: s.venue.name, ...checkVenue(needs, s.venue) })),
  });
}
