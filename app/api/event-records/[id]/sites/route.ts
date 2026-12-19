// Events stage 3.6: an event's dates and sites. GET for whoever sees "Dates and sites"; POST adds a date (the events
// lead, PMs and directors).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadSites, MAX_SITES, sitesJson } from "@/lib/eventSites";
import { readSite } from "@/lib/eventSitesCore";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await loadSites((await params).id, false);
  if ("error" in got) return got.error;
  return NextResponse.json(await sitesJson(got.event.id, got.event.productionId, got.v.eventsRole));
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await loadSites((await params).id, true);
  if ("error" in got) return got.error;
  const f = readSite(((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>, true);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  if ((await prisma.eventSite.count({ where: { eventRecordId: got.event.id } })) >= MAX_SITES) return NextResponse.json({ error: `An event can have up to ${MAX_SITES} dates` }, { status: 400 });
  await prisma.eventSite.create({ data: { eventRecordId: got.event.id, day: f.day!, site: f.site!, postcode: f.postcode ?? null, status: f.status ?? "pencilled", crewNeeded: f.crewNeeded ?? null, notes: f.notes ?? null } });
  return NextResponse.json(await sitesJson(got.event.id, got.event.productionId, got.v.eventsRole), { status: 201 });
}
