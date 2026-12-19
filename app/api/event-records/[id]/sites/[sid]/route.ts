// Events stage 3.6: change or take off one date and site. Its licences stay on Safety and licensing, unmarked.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadSites, sitesJson } from "@/lib/eventSites";
import { readSite } from "@/lib/eventSitesCore";

type P = { params: Promise<{ id: string; sid: string }> };
async function load(p: P["params"]) {
  const { id, sid } = await p;
  const got = await loadSites(id, true);
  if ("error" in got) return got;
  const site = await prisma.eventSite.findFirst({ where: { id: Number(sid) || 0, eventRecordId: got.event.id } });
  if (!site) return { error: NextResponse.json({ error: "That date isn't on this event" }, { status: 404 }) };
  return { ...got, site };
}

export async function PUT(req: NextRequest, { params }: P) {
  const got = await load(params);
  if ("error" in got) return got.error;
  const f = readSite(((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>, false);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  await prisma.eventSite.update({ where: { id: got.site.id }, data: f });
  return NextResponse.json(await sitesJson(got.event.id, got.event.productionId, got.v.eventsRole));
}

export async function DELETE(_req: NextRequest, { params }: P) {
  const got = await load(params);
  if ("error" in got) return got.error;
  await prisma.$transaction([
    prisma.eventLicence.updateMany({ where: { eventRecordId: got.event.id, siteId: got.site.id }, data: { siteId: null } }),
    prisma.eventSite.delete({ where: { id: got.site.id } }),
  ]);
  return NextResponse.json(await sitesJson(got.event.id, got.event.productionId, got.v.eventsRole));
}
