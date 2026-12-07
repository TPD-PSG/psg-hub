import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { requireRecordAccess } from "@/lib/access";
import { toDate } from "@/lib/parse";
import { END_BEFORE_START, sentOr, wrongWayRound } from "@/lib/dateOrder";
import { staffClash } from "@/lib/plannerServer";

export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const rec = await requireRecordAccess("staffAssignment", id);
  if ("error" in rec) return rec.error;
  const body = await req.json().catch(() => ({}));
  const backwards = wrongWayRound([[sentOr(body, "startDate"), sentOr(body, "endDate"), END_BEFORE_START]]);
  if (backwards) return backwards;
  const clash = await staffClash(body, Number(id)); // warn, then let them carry on (resource planning)
  if (clash) return clash;
  const assignment = await prisma.staffAssignment.update({
    where: { id: Number(id) },
    data: {
      userId: Number(body.userId),
      productionId: Number(body.productionId),
      tourStopId: body.tourStopId ? Number(body.tourStopId) : null,
      startDate: toDate(body.startDate),
      endDate: toDate(body.endDate),
      activityType: body.activityType || null,
      notes: body.notes || null,
    },
    include: {
      user: { select: { id: true, name: true, avatarUrl: true, color: true } },
      production: { select: { id: true, name: true } },
      tourStop: { select: { id: true, venue: { select: { name: true, city: true } } } },
    },
  });
  return NextResponse.json(assignment);
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const rec = await requireRecordAccess("staffAssignment", id);
  if ("error" in rec) return rec.error;
  await prisma.staffAssignment.delete({ where: { id: Number(id) } });
  return NextResponse.json({ ok: true });
}
