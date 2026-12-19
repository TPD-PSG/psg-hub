// Events stage 4.4: an event's income. GET everything; PUT { fundraiseTarget }; POST { sponsor } | { trader } |
// { fundraise } adds one.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { incomeJson, loadIncome } from "@/lib/eventIncome";
import { readFundraise, readSponsor, readTrader } from "@/lib/eventIncomeCore";

type P = { params: Promise<{ id: string }> };
const MAX = { sponsor: 100, trader: 300, fundraise: 1000 };

export async function GET(_req: NextRequest, { params }: P) {
  const got = await loadIncome((await params).id, false);
  if ("error" in got) return got.error;
  return NextResponse.json(await incomeJson(got.event.id, got.v.eventsRole));
}

export async function PUT(req: NextRequest, { params }: P) {
  const got = await loadIncome((await params).id, true);
  if ("error" in got) return got.error;
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const t = b.fundraiseTarget === null || b.fundraiseTarget === "" ? null : Number(b.fundraiseTarget);
  if (t !== null && (!Number.isFinite(t) || t < 0 || t > 100_000_000)) return NextResponse.json({ error: "The target is an amount" }, { status: 400 });
  await prisma.eventRecord.update({ where: { id: got.event.id }, data: { fundraiseTarget: t } });
  return NextResponse.json(await incomeJson(got.event.id, got.v.eventsRole));
}

export async function POST(req: NextRequest, { params }: P) {
  const got = await loadIncome((await params).id, true);
  if ("error" in got) return got.error;
  const eventRecordId = got.event.id;
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const full = NextResponse.json({ error: "That's as many as an event can have" }, { status: 400 });
  if (b.sponsor) {
    const s = readSponsor(b.sponsor as Record<string, unknown>, true);
    if ("error" in s) return NextResponse.json({ error: s.error }, { status: 400 });
    if ((await prisma.eventSponsor.count({ where: { eventRecordId } })) >= MAX.sponsor) return full;
    await prisma.eventSponsor.create({ data: { eventRecordId, ...(s as { name: string }) } });
  } else if (b.trader) {
    const t = readTrader(b.trader as Record<string, unknown>, true);
    if ("error" in t) return NextResponse.json({ error: t.error }, { status: 400 });
    if ((await prisma.eventTrader.count({ where: { eventRecordId } })) >= MAX.trader) return full;
    await prisma.eventTrader.create({ data: { eventRecordId, ...(t as { name: string }) } });
  } else if (b.fundraise) {
    const f = readFundraise(b.fundraise as Record<string, unknown>, true);
    if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
    if ((await prisma.eventFundraise.count({ where: { eventRecordId } })) >= MAX.fundraise) return full;
    await prisma.eventFundraise.create({ data: { eventRecordId, ...(f as { label: string }) } });
  } else return NextResponse.json({ error: "Add a sponsor, trader or fundraising" }, { status: 400 });
  return NextResponse.json(await incomeJson(eventRecordId, got.v.eventsRole), { status: 201 });
}
