// One production schedule: its name, venue, PM, version, standing notes and crew columns.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRecordAccess } from "@/lib/access";
import { cleanColumns } from "@/lib/scheduleGrid";
import { SCHEDULE_INCLUDE, shapeSchedule } from "@/lib/productionSchedules";

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) || null : undefined);

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rec = await requireRecordAccess("productionSchedule", id);
  if ("error" in rec) return rec.error;
  const s = await prisma.productionSchedule.findUnique({ where: { id: Number(id) }, include: SCHEDULE_INCLUDE });
  if (!s) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(shapeSchedule(s));
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rec = await requireRecordAccess("productionSchedule", id);
  if ("error" in rec) return rec.error;
  const body = await req.json().catch(() => ({}));
  const name = text(body.name, 120);
  if (body.name !== undefined && !name) return NextResponse.json({ error: "Give the schedule a name" }, { status: 400 });
  let columns: string | undefined;
  if (body.columns !== undefined) {
    const cols = cleanColumns(body.columns);
    if (!cols) return NextResponse.json({ error: "Those columns don't look right" }, { status: 400 });
    columns = JSON.stringify(cols);
  }
  let version: number | undefined;
  if (body.version !== undefined) {
    version = Number(body.version);
    if (!Number.isInteger(version) || version < 1 || version > 999) return NextResponse.json({ error: "The version is a whole number from 1" }, { status: 400 });
  }
  const s = await prisma.productionSchedule.update({
    where: { id: Number(id) },
    data: {
      name: name ?? undefined, venue: text(body.venue, 200), managerName: text(body.managerName, 120),
      headerNotes: typeof body.headerNotes === "string" ? body.headerNotes.slice(0, 4000) || null : undefined,
      columns, version,
      // Setting the version by hand isn't a change to the schedule itself
      changedAt: Object.keys(body).some(k => k !== "version") ? new Date() : undefined,
    },
    include: SCHEDULE_INCLUDE,
  });
  return NextResponse.json(shapeSchedule(s));
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rec = await requireRecordAccess("productionSchedule", id);
  if ("error" in rec) return rec.error;
  await prisma.productionSchedule.delete({ where: { id: Number(id) } });
  return NextResponse.json({ ok: true });
}
