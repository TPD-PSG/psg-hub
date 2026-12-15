import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { afterBudgetChange } from "@/lib/budgetAlerts";
import { requireRecordAccess } from "@/lib/access";
import { toDate } from "@/lib/parse";
import { renumberStops } from "@/lib/tourStopNumbers";
import { sentOr, wrongWayRound } from "@/lib/dateOrder"; // a bad date counts as blank, not a server error (audit round 2)
import { settledStatus } from "@/lib/advancingStatus";

export const dynamic = "force-dynamic";

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const rec = await requireRecordAccess("tourStop", id);
  if ("error" in rec) return rec.error;
  const body = await req.json().catch(() => ({}));
  const to = body.stopNumber != null ? Number(body.stopNumber) : null;
  if (to !== null && !(Number.isInteger(to) && to > 0)) return NextResponse.json({ error: "Pick a stop number" }, { status: 400 });
  // Dates in order: get-in, shows, get-out; a date not sent counts as the saved one (8 Dec 2026)
  const had = await prisma.tourStop.findUnique({ where: { id: Number(id) }, select: { loadInDate: true, startDate: true, performanceStart: true, performanceEnd: true, endDate: true } });
  const inDay = sentOr(body, "loadInDate", had?.loadInDate) ?? sentOr(body, "startDate", had?.startDate), perfFrom = sentOr(body, "performanceStart", had?.performanceStart), perfTo = sentOr(body, "performanceEnd", had?.performanceEnd), outDay = sentOr(body, "endDate", had?.endDate);
  const backwards = wrongWayRound([
    [inDay, perfFrom, "The first show is before the get-in"],
    [perfFrom, perfTo, "The last show is before the first show"],
    [inDay, outDay, "The get-out is before the get-in"],
    [perfTo, outDay, "The get-out is before the last show"],
  ]);
  if (backwards) return backwards;
  let stop = await prisma.tourStop.update({
    where: { id: Number(id) },
    data: {
      venueId: body.venueId ? Number(body.venueId) : undefined,
      loadInDate: body.loadInDate !== undefined ? ((toDate(body.loadInDate) ?? null)) : undefined,
      startDate: body.startDate !== undefined ? ((toDate(body.startDate) ?? null)) : undefined,
      endDate: body.endDate !== undefined ? ((toDate(body.endDate) ?? null)) : undefined,
      performanceStart: body.performanceStart !== undefined ? ((toDate(body.performanceStart) ?? null)) : undefined,
      performanceEnd: body.performanceEnd !== undefined ? ((toDate(body.performanceEnd) ?? null)) : undefined,
      notes: body.notes !== undefined ? body.notes : undefined,
      advancingStatus: body.advancingStatus !== undefined ? body.advancingStatus : undefined,
      contraEstimate: body.contraEstimate !== undefined ? (body.contraEstimate === null ? null : Number(body.contraEstimate)) : undefined,
      contraActual: body.contraActual !== undefined ? (body.contraActual === null ? null : Number(body.contraActual)) : undefined,
    },
    include: { venue: { select: { id: true, name: true, city: true } } },
  });
  // Numbers follow the dates: re-dated or moved, the tour is renumbered (roadmap, Tom, 7 Dec 2026)
  const redated = ["loadInDate", "startDate", "performanceStart"].some(k => body[k] !== undefined);
  if (to !== null || redated) {
    if (await renumberStops(stop.productionId, to !== null ? { id: stop.id, to } : undefined)) {
      stop = await prisma.tourStop.findUniqueOrThrow({ where: { id: stop.id }, include: { venue: { select: { id: true, name: true, city: true } } } });
    }
  }
  // The contra actual ticks "Contra settled", so the card moves to Settled (or back to Closed if cleared), 15 Dec 2026
  if (body.contraActual !== undefined && body.advancingStatus === undefined) {
    const next = settledStatus(stop.advancingStatus, stop.contraActual != null);
    if (next !== stop.advancingStatus) stop = await prisma.tourStop.update({ where: { id: stop.id }, data: { advancingStatus: next }, include: { venue: { select: { id: true, name: true, city: true } } } });
  }
  if (body.contraActual !== undefined) await afterBudgetChange(stop.productionId);
  return NextResponse.json(stop);
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const rec = await requireRecordAccess("tourStop", id);
  if ("error" in rec) return rec.error;
  const gone = await prisma.tourStop.delete({ where: { id: Number(id) }, select: { productionId: true } });
  await renumberStops(gone.productionId); // close the gap
  await afterBudgetChange(gone.productionId);
  return NextResponse.json({ ok: true });
}
