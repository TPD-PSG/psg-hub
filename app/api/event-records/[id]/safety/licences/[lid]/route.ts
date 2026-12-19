// Events stage 2.3: change or remove a licence or date.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEvent } from "@/lib/events";
import { readLicence } from "@/lib/eventsCore";
import { canEditSafety, safetyJson } from "@/lib/eventSafety";
import { siteOnEvent } from "@/lib/eventSites";

async function load(id: string, lid: string) {
  const got = await requireEvent(id);
  if ("error" in got) return got;
  if (!canEditSafety(got.v.eventsRole)) return { error: NextResponse.json({ error: "Only the events team can change licences" }, { status: 403 }) };
  const lic = await prisma.eventLicence.findFirst({ where: { id: Number(lid) || 0, eventRecordId: got.event.id }, select: { id: true } });
  if (!lic) return { error: NextResponse.json({ error: "Licence not found" }, { status: 404 }) };
  return { ...got, lic };
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string; lid: string }> }) {
  const { id, lid } = await params;
  const got = await load(id, lid);
  if ("error" in got) return got.error;
  const body = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const f = readLicence(body, false);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  const siteId = body.siteId === undefined ? undefined : await siteOnEvent(body.siteId, got.event.id);
  if (siteId === false) return NextResponse.json({ error: "That date isn't on this event" }, { status: 400 });
  await prisma.eventLicence.update({ where: { id: got.lic.id }, data: { ...f, ...(siteId !== undefined ? { siteId } : {}) } });
  return NextResponse.json({ ...(await safetyJson(got.event.id, got.event.productionId)), canEdit: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string; lid: string }> }) {
  const { id, lid } = await params;
  const got = await load(id, lid);
  if ("error" in got) return got.error;
  await prisma.eventLicence.delete({ where: { id: got.lic.id } });
  return NextResponse.json({ ...(await safetyJson(got.event.id, got.event.productionId)), canEdit: true });
}
