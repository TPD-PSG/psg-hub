// Events (stage 1.1, 19 Dec 2026): one event — read and edit. Its shared parts (schedule, crew, budget…) use the
// production's own APIs, which apply the events roles (lib/access).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEvent, eventJson, readEventForm } from "@/lib/events";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const got = await requireEvent(id);
  if ("error" in got) return got.error;
  return NextResponse.json(await eventJson(got.event));
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const got = await requireEvent(id);
  if ("error" in got) return got.error;
  if (got.v.eventsRole === "crew" || got.v.eventsRole === "finance") return NextResponse.json({ error: "Only the events team can change an event" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const f = await readEventForm(body && typeof body === "object" ? body : {}, true);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  // Dates sent one at a time still have to sit the right way round with the ones already saved
  const e = got.event, p = e.production;
  const pick = (k: string, cur: Date | null) => (k in f.prod ? (f.prod[k] as Date | null) : k in f.ev ? (f.ev[k] as Date | null) : cur);
  const seq = [pick("startDate", p.startDate), pick("liveStart", e.liveStart), pick("liveEnd", e.liveEnd), pick("endDate", p.endDate)].filter((d): d is Date => !!d);
  for (let i = 1; i < seq.length; i++) if (seq[i] < seq[i - 1]) return NextResponse.json({ error: "The dates are the wrong way round: build, then live, then de-rig" }, { status: 400 });
  // A new events lead joins the team
  const lead = f.ev.eventsLeadId as number | null | undefined;
  await prisma.$transaction([
    prisma.eventRecord.update({ where: { id: e.id }, data: f.ev }),
    ...(Object.keys(f.prod).length ? [prisma.production.update({ where: { id: p.id }, data: f.prod })] : []),
    ...(lead ? [prisma.productionTeam.upsert({ where: { productionId_userId: { productionId: p.id, userId: lead } }, create: { productionId: p.id, userId: lead }, update: {} })] : []),
  ]);
  const again = await requireEvent(id);
  return "error" in again ? again.error : NextResponse.json(await eventJson(again.event));
}
