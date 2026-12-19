// Events stage 4.4: one fundraising line (a donation, raffle, auction lot). PUT it; DELETE takes them off.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { incomeJson, loadIncome } from "@/lib/eventIncome";
import { readFundraise } from "@/lib/eventIncomeCore";

type P = { params: Promise<{ id: string; fid: string }> };
async function load(p: P["params"]) {
  const { id, fid } = await p;
  const got = await loadIncome(id, true);
  if ("error" in got) return got;
  const t = await prisma.eventFundraise.findFirst({ where: { id: Number(fid) || 0, eventRecordId: got.event.id }, select: { id: true } });
  if (!t) return { error: NextResponse.json({ error: "That isn't on this event" }, { status: 404 }) };
  return { ...got, t };
}

export async function PUT(req: NextRequest, { params }: P) {
  const got = await load(params);
  if ("error" in got) return got.error;
  const t = readFundraise(((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>, false);
  if ("error" in t) return NextResponse.json({ error: t.error }, { status: 400 });
  await prisma.eventFundraise.update({ where: { id: got.t.id }, data: t });
  return NextResponse.json(await incomeJson(got.event.id, got.v.eventsRole));
}

export async function DELETE(_req: NextRequest, { params }: P) {
  const got = await load(params);
  if ("error" in got) return got.error;
  await prisma.eventFundraise.delete({ where: { id: got.t.id } });
  return NextResponse.json(await incomeJson(got.event.id, got.v.eventsRole));
}
