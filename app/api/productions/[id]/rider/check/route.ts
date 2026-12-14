// Production riders stage 7 (14 Dec 2026): the rider against every venue it goes to (a tour's stops, or the
// show's own venue): sizes from the fit check, power, the venue's known problems, problems it raised on the
// rider. GET: anyone who can open the Rider section; nothing is changed.
import { NextResponse } from "next/server";
import { requireProductionAccess } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { fromRow } from "@/lib/riderCore";
import { checkStop } from "@/lib/riderCheckCore";
import { listVenues } from "../venues/list";

const SIZES = {
  detail: { select: { stageWidthMm: true, stageDepthMm: true, prosWidthMm: true, prosHeightMm: true, wingLeftMm: true, wingRightMm: true, gridHeightMm: true, flyingSystem: true, flyBars: true, flyBarLengthMm: true, flyBarLimitKg: true, power: true } },
  dropOff: { select: { doorWidthMm: true, doorHeightMm: true, lengthLimitMm: true, heightLimitMm: true, weightLimitKg: true, bays: true } },
  fitNotes: { select: { text: true }, orderBy: { createdAt: "desc" as const } },
} as const;

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id, "rider");
  if ("error" in access) return access.error;
  const productionId = Number(id);
  const [rider, needs, stops] = await Promise.all([
    prisma.productionRider.findUnique({ where: { productionId } }),
    prisma.productionFitNeeds.findUnique({ where: { productionId } }),
    listVenues(productionId, false),
  ]);
  if (!rider || !stops) return NextResponse.json({ error: "This show has no rider yet" }, { status: 404 });
  const power = fromRow(rider).power;
  const ids = [...new Set(stops.map(s => s.venueId).filter((x): x is number => x != null))];
  const venues = await prisma.venue.findMany({ where: { id: { in: ids } }, select: { id: true, ...SIZES } });
  const byId = new Map(venues.map(v => [v.id, v]));
  return NextResponse.json(stops.map(s => {
    const v = s.venueId != null ? byId.get(s.venueId) : undefined;
    return {
      tourStopId: s.tourStopId, stopNumber: s.stopNumber, venueId: s.venueId, venueName: s.venueName, city: s.city, inDirectory: !!v,
      ...checkStop({ needs: needs as Record<string, unknown> | null, sizes: { detail: v?.detail ?? null, dropOff: v?.dropOff ?? null }, power, venuePower: v?.detail?.power ?? null, fitNotes: v?.fitNotes.map(n => n.text) ?? [], problems: s.problems }),
    };
  }));
}
