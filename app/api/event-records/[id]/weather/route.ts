// Events stage 3.5: the event's weather. GET for everyone who sees the checklist (the saved forecast, refreshed from
// the Met Office on the live server when over 3 hours old); PUT { weatherPostcode } for an open site with no venue;
// POST { refresh: true } asks now (6 an hour per event). Changes by the events team.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEvent } from "@/lib/events";
import { roleSees } from "@/lib/eventsCore";
import { eventsRules } from "@/lib/eventSettings";
import { canEditChecklist } from "@/lib/eventChecklist";
import { cleanPostcode } from "@/lib/geoCore";
import { allowUse } from "@/lib/rate-limit";
import { weatherJson } from "@/lib/eventWeather";

async function load(id: string, edit: boolean) {
  const got = await requireEvent(id);
  if ("error" in got) return got;
  if (!roleSees(got.v.eventsRole, "checklist", await eventsRules())) return { error: NextResponse.json({ error: "The weather isn't part of your events role" }, { status: 403 }) };
  if (edit && !canEditChecklist(got.v.eventsRole)) return { error: NextResponse.json({ error: "Only the events team can change the weather settings" }, { status: 403 }) };
  return got;
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await load((await params).id, false);
  if ("error" in got) return got.error;
  return NextResponse.json(await weatherJson(got.event.id, { refresh: true }));
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await load((await params).id, true);
  if ("error" in got) return got.error;
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const raw = typeof b.weatherPostcode === "string" ? b.weatherPostcode.trim() : "";
  const pc = raw ? cleanPostcode(raw) : null;
  if (raw && !pc) return NextResponse.json({ error: "That doesn't look like a UK postcode" }, { status: 400 });
  await prisma.eventRecord.update({ where: { id: got.event.id }, data: { weatherPostcode: pc } });
  return NextResponse.json(await weatherJson(got.event.id, { refresh: true }));
}

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await load((await params).id, true);
  if ("error" in got) return got.error;
  if (!allowUse(`event-weather:${got.event.id}`, 6, 3600e3)) return NextResponse.json({ error: "The forecast was asked for a lot this hour: try again later" }, { status: 429 });
  return NextResponse.json(await weatherJson(got.event.id, { refresh: true, force: true }));
}
