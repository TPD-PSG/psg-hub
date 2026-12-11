// A show's production schedules (11 Dec 2026, replacing call sheets). GET: every schedule with its
// days. POST: a new one, with a day for each date from..to, starting from the show's last
// schedule's columns and notes (or PSG's standard set).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProductionAccess } from "@/lib/access";
import { venueForDay } from "@/lib/callSheets";
import { dayOf, nextDay, SCHEDULE_INCLUDE, shapeSchedule, startingPoint } from "@/lib/productionSchedules";

const MAX_DAYS = 120;

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id, "callsheets");
  if ("error" in access) return access.error;
  const list = await prisma.productionSchedule.findMany({ where: { productionId: Number(id) }, include: SCHEDULE_INCLUDE, orderBy: { createdAt: "asc" } });
  return NextResponse.json(list.map(shapeSchedule));
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id, "callsheets");
  if ("error" in access) return access.error;
  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "";
  if (!name) return NextResponse.json({ error: "Give the schedule a name" }, { status: 400 });
  const from = dayOf(body.from), to = dayOf(body.to) ?? from;
  if ((body.from && !from) || (body.to && !to)) return NextResponse.json({ error: "Those dates don't look right" }, { status: 400 });
  if (from && to && to < from) return NextResponse.json({ error: "The last day is before the first" }, { status: 400 });
  const dates: Date[] = [];
  if (from && to) for (let d = from; d <= to; d = nextDay(d)) {
    dates.push(d);
    if (dates.length > MAX_DAYS) return NextResponse.json({ error: `A schedule can start with up to ${MAX_DAYS} days` }, { status: 400 });
  }
  const productionId = Number(id);
  const start = await startingPoint(productionId);
  const typedVenue = typeof body.venue === "string" ? body.venue.trim().slice(0, 200) : "";
  const venue = typedVenue || (from ? await venueForDay(productionId, from) : null);
  const typedPm = typeof body.managerName === "string" ? body.managerName.trim().slice(0, 120) : "";
  const s = await prisma.productionSchedule.create({
    data: {
      productionId, name, venue: venue || null, managerName: typedPm || start.managerName,
      headerNotes: start.headerNotes, columns: JSON.stringify(start.columns),
      days: { create: dates.map(date => ({ date })) },
    },
    include: SCHEDULE_INCLUDE,
  });
  return NextResponse.json(shapeSchedule(s), { status: 201 });
}
