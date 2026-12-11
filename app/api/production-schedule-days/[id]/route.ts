// One day of a production schedule: its rows (time, action, crew changes, note), no-calls label,
// the box underneath (haulage and deliveries) and its date.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRecordAccess } from "@/lib/access";
import { cleanRows } from "@/lib/scheduleGrid";
import { dayOf, touchSchedule } from "@/lib/productionSchedules";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rec = await requireRecordAccess("productionScheduleDay", id);
  if ("error" in rec) return rec.error;
  const body = await req.json().catch(() => ({}));
  const day = await prisma.productionScheduleDay.findUnique({ where: { id: Number(id) }, select: { scheduleId: true, date: true } });
  if (!day) return NextResponse.json({ error: "Not found" }, { status: 404 });
  let rows: string | undefined;
  if (body.rows !== undefined) {
    const clean = cleanRows(body.rows);
    if (!clean) return NextResponse.json({ error: "Those rows don't look right" }, { status: 400 });
    rows = JSON.stringify(clean);
  }
  let date: Date | undefined;
  if (body.date !== undefined) {
    const d = dayOf(body.date);
    if (!d) return NextResponse.json({ error: "That date doesn't look right" }, { status: 400 });
    if (d.getTime() !== day.date.getTime() && await prisma.productionScheduleDay.findUnique({ where: { scheduleId_date: { scheduleId: day.scheduleId, date: d } }, select: { id: true } })) {
      return NextResponse.json({ error: "This schedule already has that day" }, { status: 409 });
    }
    date = d;
  }
  const saved = await prisma.productionScheduleDay.update({
    where: { id: Number(id) },
    data: {
      rows, date,
      noCalls: typeof body.noCalls === "boolean" ? body.noCalls : undefined,
      label: typeof body.label === "string" ? body.label.trim().slice(0, 120) || null : undefined,
      extra: typeof body.extra === "string" ? body.extra.slice(0, 4000) || null : undefined,
    },
  });
  await touchSchedule(day.scheduleId);
  return NextResponse.json({ id: saved.id, date: saved.date.toISOString().slice(0, 10), rows: JSON.parse(saved.rows), noCalls: saved.noCalls, label: saved.label, extra: saved.extra });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rec = await requireRecordAccess("productionScheduleDay", id);
  if ("error" in rec) return rec.error;
  const day = await prisma.productionScheduleDay.delete({ where: { id: Number(id) }, select: { scheduleId: true } });
  await touchSchedule(day.scheduleId);
  return NextResponse.json({ ok: true });
}
