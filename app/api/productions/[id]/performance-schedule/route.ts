import { NextRequest, NextResponse } from "next/server";
import { missing } from "@/lib/required";
import { prisma } from "@/lib/prisma";
import { requireProductionAccess } from "@/lib/access";
import { cleanTimes, overridesFor, SHOW_KINDS, type ShowKind } from "@/lib/performanceCore";

export const dynamic = "force-dynamic";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id);
  if ("error" in access) return access.error;
  const productionId = Number(id);

  const schedule = await prisma.performanceSchedule.findUnique({ where: { productionId } });
  const overrides = await prisma.performanceDateOverride.findMany({
    where: { productionId },
    orderBy: { date: "asc" },
  });
  return NextResponse.json({ schedule, overrides });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id);
  if ("error" in access) return access.error;
  const productionId = Number(id);
  const body = await req.json().catch(() => ({}));

  const bits = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) < 128 ? (v as number) : 0);
  const data = {
    weekPattern: bits(body.weekPattern), matineePattern: bits(body.matineePattern),
    // Three-show days and show times (15 Dec 2026); left as they are when not sent
    ...(body.matinee2Pattern !== undefined ? { matinee2Pattern: bits(body.matinee2Pattern) } : {}),
    ...(body.showTimes !== undefined ? { showTimes: cleanTimes(body.showTimes) } : {}),
  };
  const schedule = await prisma.performanceSchedule.upsert({ where: { productionId }, create: { productionId, ...data }, update: data });
  return NextResponse.json(schedule);
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id);
  if ("error" in access) return access.error;
  const productionId = Number(id);
  const body = await req.json().catch(() => ({}));
  const bad = missing(body, { date: "Pick a date", type: "Say what kind of day it is" });
  if (bad) return bad;

  // Toggle: if override exists remove it, otherwise create it
  const existing = await prisma.performanceDateOverride.findFirst({
    where: { productionId, date: body.date, type: body.type },
  });
  if (existing) {
    await prisma.performanceDateOverride.delete({ where: { id: existing.id } });
    return NextResponse.json({ deleted: true });
  }
  const override = await prisma.performanceDateOverride.create({
    data: { productionId, date: body.date, type: body.type },
  });
  return NextResponse.json(override);
}

/**
 * One date's shows (15 Dec 2026): { date, shows: { matinee: { on, time }, matinee2: {…}, evening: {…} } }
 * replaces that date's one-off changes with whatever differs from the weekly pattern. shows: null puts the
 * date back to the weekly pattern.
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id);
  if ("error" in access) return access.error;
  const productionId = Number(id);
  const body = await req.json().catch(() => ({}));
  const date = typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : null;
  if (!date) return NextResponse.json({ error: "Pick a date" }, { status: 400 });
  const sched = (await prisma.performanceSchedule.findUnique({ where: { productionId } })) ?? { weekPattern: 0, matineePattern: 0, matinee2Pattern: 0, showTimes: null };
  const want: Partial<Record<ShowKind, { on: boolean; time?: string | null }>> = {};
  if (body.shows && typeof body.shows === "object") for (const k of SHOW_KINDS) {
    const v = body.shows[k];
    if (v && typeof v === "object") want[k] = { on: !!v.on, time: typeof v.time === "string" ? v.time : null };
  }
  const rows = body.shows ? overridesFor(date, sched, want) : [];
  await prisma.$transaction([
    prisma.performanceDateOverride.deleteMany({ where: { productionId, date } }),
    ...rows.map(r => prisma.performanceDateOverride.create({ data: { productionId, date, type: r.type, time: r.time } })),
  ]);
  return NextResponse.json({ date, overrides: rows });
}
