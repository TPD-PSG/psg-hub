// Events stage 2.5: the event's insurance (event cancellation cover, the client's own cover): events lead, directors.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEvent } from "@/lib/events";
import { cleanInsurance } from "@/lib/eventsCore";
import { canEditContract, contractsJson } from "@/lib/eventContracts";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await requireEvent((await params).id);
  if ("error" in got) return got.error;
  if (!canEditContract(got.v.eventsRole)) return NextResponse.json({ error: "Only the events lead and directors change insurance" }, { status: 403 });
  const ins = cleanInsurance((await req.json().catch(() => ({}))) ?? {});
  await prisma.eventRecord.update({ where: { id: got.event.id }, data: { insurance: JSON.stringify(ins) } });
  return NextResponse.json({ ...(await contractsJson(got.event.id)), canEdit: true });
}
