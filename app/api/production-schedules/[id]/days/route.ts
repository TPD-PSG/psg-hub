// Adding a day to a production schedule: blank, or a copy of another day of it ({ copyFrom }).
// With no date it goes the day after the schedule's last day.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRecordAccess } from "@/lib/access";
import { newId, readJson, type ScheduleRow } from "@/lib/scheduleGrid";
import { dayOf, nextDay, touchSchedule } from "@/lib/productionSchedules";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rec = await requireRecordAccess("productionSchedule", id);
  if ("error" in rec) return rec.error;
  const scheduleId = Number(id);
  const body = await req.json().catch(() => ({}));
  let date = dayOf(body.date);
  if (body.date && !date) return NextResponse.json({ error: "That date doesn't look right" }, { status: 400 });
  if (!date) {
    const last = await prisma.productionScheduleDay.findFirst({ where: { scheduleId }, orderBy: { date: "desc" }, select: { date: true } });
    if (!last) return NextResponse.json({ error: "Pick a date for the first day" }, { status: 400 });
    date = nextDay(last.date);
  }
  if (await prisma.productionScheduleDay.findUnique({ where: { scheduleId_date: { scheduleId, date } }, select: { id: true } })) {
    return NextResponse.json({ error: "This schedule already has that day" }, { status: 409 });
  }
  let copy: { rows: string; extra: string | null; noCalls: boolean; label: string | null } | null = null;
  if (body.copyFrom) {
    copy = await prisma.productionScheduleDay.findFirst({ where: { id: Number(body.copyFrom), scheduleId }, select: { rows: true, extra: true, noCalls: true, label: true } });
    if (!copy) return NextResponse.json({ error: "The day to copy isn't on this schedule" }, { status: 400 });
  }
  // Copied rows get new ids so the two days are edited apart
  const rows = copy ? JSON.stringify(readJson<ScheduleRow[]>(copy.rows, []).map(r => ({ ...r, id: newId() }))) : "[]";
  const day = await prisma.productionScheduleDay.create({ data: { scheduleId, date, rows, extra: copy?.extra ?? null, noCalls: copy?.noCalls ?? false, label: copy?.label ?? null } });
  await touchSchedule(scheduleId);
  return NextResponse.json({ id: day.id, date: day.date.toISOString().slice(0, 10) }, { status: 201 });
}
