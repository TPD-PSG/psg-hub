// Duplicating a production schedule (11 Dec 2026), e.g. for the next venue on a tour that runs the
// same. { name, venue, from }: every day, row, crew number, note, column and standing note comes
// across, with the days moved so the pattern starts on `from` (left out: the same dates). The copy
// starts at version 1 with nothing sent.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRecordAccess } from "@/lib/access";
import { newId, readJson, type ScheduleRow } from "@/lib/scheduleGrid";
import { dayOf, SCHEDULE_INCLUDE, shapeSchedule } from "@/lib/productionSchedules";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rec = await requireRecordAccess("productionSchedule", id);
  if ("error" in rec) return rec.error;
  const body = await req.json().catch(() => ({}));
  const src = await prisma.productionSchedule.findUnique({ where: { id: Number(id) }, include: { days: { orderBy: { date: "asc" } } } });
  if (!src) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "";
  if (!name) return NextResponse.json({ error: "Give the new schedule a name" }, { status: 400 });
  const from = body.from ? dayOf(body.from) : null;
  if (body.from && !from) return NextResponse.json({ error: "That date doesn't look right" }, { status: 400 });
  const shift = from && src.days.length ? from.getTime() - src.days[0].date.getTime() : 0;
  const venue = typeof body.venue === "string" ? body.venue.trim().slice(0, 200) || null : src.venue;
  const copy = await prisma.productionSchedule.create({
    data: {
      productionId: src.productionId, name, venue, managerName: src.managerName,
      headerNotes: src.headerNotes, columns: src.columns, version: 1,
      days: {
        create: src.days.map(d => ({
          date: new Date(d.date.getTime() + shift), noCalls: d.noCalls, label: d.label, extra: d.extra,
          rows: JSON.stringify(readJson<ScheduleRow[]>(d.rows, []).map(r => ({ ...r, id: newId() }))),
        })),
      },
    },
    include: SCHEDULE_INCLUDE,
  });
  return NextResponse.json(shapeSchedule(copy), { status: 201 });
}
