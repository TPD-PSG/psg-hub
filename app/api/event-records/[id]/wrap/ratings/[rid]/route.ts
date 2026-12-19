// Events stage 4.5: take a wrap-up rating off.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadWrap, wrapJson } from "@/lib/eventWrap";

type P = { params: Promise<{ id: string; rid: string }> };
export async function DELETE(_req: NextRequest, { params }: P) {
  const { id, rid } = await params;
  const got = await loadWrap(id, true);
  if ("error" in got) return got.error;
  const r = await prisma.eventRating.findFirst({ where: { id: Number(rid) || 0, eventRecordId: got.event.id } });
  if (!r) return NextResponse.json({ error: "That rating isn't on this event" }, { status: 404 });
  await prisma.eventRating.delete({ where: { id: r.id } });
  return NextResponse.json(await wrapJson(got.event.id, got.v.eventsRole));
}
