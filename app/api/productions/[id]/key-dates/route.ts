import { NextResponse } from "next/server";
import { requireProductionAccess } from "@/lib/access";
import { missingDates, toDate } from "@/lib/parse";
import { prisma } from "@/lib/prisma";
import { END_BEFORE_START, sentOr, wrongWayRound } from "@/lib/dateOrder";
import { syncFeeStageDates } from "@/lib/pmBilling";


export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id);
  if ("error" in access) return access.error;
  const keyDates = await prisma.productionKeyDate.findMany({
    where: { productionId: Number(id) },
    orderBy: { startDate: "asc" },
  });
  return NextResponse.json(keyDates);
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id);
  if ("error" in access) return access.error;
  const body = await req.json().catch(() => ({}));
  const badDate = missingDates(body, ["startDate"]);
  if (badDate) return badDate;
  const backwards = wrongWayRound([[body.startDate, sentOr(body, "endDate"), END_BEFORE_START]]);
  if (backwards) return backwards;
  const keyDate = await prisma.productionKeyDate.create({
    data: {
      productionId: Number(id),
      type: body.type,
      label: body.label || null,
      startDate: toDate(body.startDate)!,
      endDate: (toDate(body.endDate) ?? null),
      notes: body.notes || null,
    },
  });
  await syncFeeStageDates(keyDate.productionId); // PM fee stages on this milestone follow it (12 Dec 2026)
  return NextResponse.json(keyDate);
}
