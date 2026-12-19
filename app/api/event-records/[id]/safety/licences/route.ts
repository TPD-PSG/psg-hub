// Events stage 2.3: add a licence or date (premises licence, TEN, road closure, SAG meeting…).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEvent } from "@/lib/events";
import { readLicence } from "@/lib/eventsCore";
import { canEditSafety, safetyJson } from "@/lib/eventSafety";
import { siteOnEvent } from "@/lib/eventSites";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await requireEvent((await params).id);
  if ("error" in got) return got.error;
  if (!canEditSafety(got.v.eventsRole)) return NextResponse.json({ error: "Only the events team can change licences" }, { status: 403 });
  const body = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const f = readLicence(body, true);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  // Stage 3.6: a licence for one date and site of a roadshow
  const siteId = await siteOnEvent(body.siteId, got.event.id);
  if (siteId === false) return NextResponse.json({ error: "That date isn't on this event" }, { status: 400 });
  const n = await prisma.eventLicence.count({ where: { eventRecordId: got.event.id } });
  if (n >= 60) return NextResponse.json({ error: "That's the most licences an event can list" }, { status: 400 });
  await prisma.eventLicence.create({ data: { eventRecordId: got.event.id, what: f.what!, dateKind: f.dateKind ?? "by", date: f.date ?? null, status: f.status ?? "to_apply", reference: f.reference ?? null, notes: f.notes ?? null, siteId, sortOrder: n } });
  return NextResponse.json({ ...(await safetyJson(got.event.id, got.event.productionId)), canEdit: true }, { status: 201 });
}
