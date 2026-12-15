import { NextResponse } from "next/server";
import { missing } from "@/lib/required";
import { requireProductionAccess } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { toDate } from "@/lib/parse";
import { renumberStops } from "@/lib/tourStopNumbers";
import { sentOr, wrongWayRound } from "@/lib/dateOrder"; // a bad date counts as blank, not a server error (audit round 2)
import { londonToday } from "@/lib/today";
import { datedStatus } from "@/lib/advancingStatus";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id);
  if ("error" in access) return access.error;
  const productionId = Number(id);
  const stops = await prisma.tourStop.findMany({
    where: { productionId },
    include: { venue: { select: { id: true, name: true, city: true, capacity: true } } },
    orderBy: { stopNumber: "asc" },
  });
  // Advancing (15 Dec 2026): stops move into In venue from the get-in day and Closed the day after closing
  const today = londonToday();
  for (const s of stops) {
    const next = datedStatus(s.advancingStatus, s, today);
    if (next !== (s.advancingStatus || "triage")) { await prisma.tourStop.update({ where: { id: s.id }, data: { advancingStatus: next } }); s.advancingStatus = next; }
  }
  return NextResponse.json(stops);
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id);
  if ("error" in access) return access.error;
  const productionId = Number(id);
  const body = await req.json().catch(() => ({}));
  const bad = missing(body, { venueId: "Pick a venue" });
  if (bad) return bad;

  // Dates in order: get-in, shows, get-out (8 Dec 2026)
  const inDay = sentOr(body, "loadInDate") ?? sentOr(body, "startDate"), perfFrom = sentOr(body, "performanceStart"), perfTo = sentOr(body, "performanceEnd"), outDay = sentOr(body, "endDate");
  const backwards = wrongWayRound([
    [inDay, perfFrom, "The first show is before the get-in"],
    [perfFrom, perfTo, "The last show is before the first show"],
    [inDay, outDay, "The get-out is before the get-in"],
    [perfTo, outDay, "The get-out is before the last show"],
  ]);
  if (backwards) return backwards;

  // Added at the end, then numbered by its dates (or put at the number asked for, if it has none)
  const last = await prisma.tourStop.findFirst({
    where: { productionId },
    orderBy: { stopNumber: "desc" },
  });
  const stopNumber = (last ? last.stopNumber : 0) + 1;

  const stop = await prisma.tourStop.create({
    data: {
      productionId,
      venueId: Number(body.venueId),
      stopNumber,
      loadInDate: (toDate(body.loadInDate) ?? null),
      startDate: (toDate(body.startDate) ?? null),
      endDate: (toDate(body.endDate) ?? null),
      performanceStart: (toDate(body.performanceStart) ?? null),
      performanceEnd: (toDate(body.performanceEnd) ?? null),
      notes: body.notes ?? null,
    },
    select: { id: true },
  });
  const to = Number(body.stopNumber);
  await renumberStops(productionId, body.stopNumber != null && Number.isFinite(to) ? { id: stop.id, to } : undefined);
  const saved = await prisma.tourStop.findUniqueOrThrow({ where: { id: stop.id }, include: { venue: { select: { id: true, name: true, city: true, capacity: true } } } });
  return NextResponse.json(saved, { status: 201 });
}
