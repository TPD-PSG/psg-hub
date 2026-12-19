// Events stage 3.1: Run sheets and on the day. GET for those with the section (crew: Ready run sheets only).
// PUT { channels } or { siteContacts }: the events lead, PMs and directors.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEvent } from "@/lib/events";
import { roleSees } from "@/lib/eventsCore";
import { eventsRules } from "@/lib/eventSettings";
import { safeJson } from "@/lib/parse";
import { canEditOnDay, onDayJson } from "@/lib/eventOnDay";
import { cleanChannels, cleanSiteContacts, type Channel } from "@/lib/eventOnDayCore";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await requireEvent((await params).id);
  if ("error" in got) return got.error;
  if (!roleSees(got.v.eventsRole, "onday", await eventsRules())) return NextResponse.json({ error: "Run sheets aren't part of your events role" }, { status: 403 });
  return NextResponse.json(await onDayJson(got.event.id, got.v.eventsRole));
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await requireEvent((await params).id);
  if ("error" in got) return got.error;
  if (!canEditOnDay(got.v.eventsRole)) return NextResponse.json({ error: "Only the events lead, PMs and directors change run sheets" }, { status: 403 });
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const data: Record<string, string> = {};
  let channels = safeJson<Channel[]>(got.event.radioChannels ?? "[]", []);
  if (b.channels !== undefined) {
    const c = cleanChannels(b.channels);
    if ("error" in c) return NextResponse.json({ error: c.error }, { status: 400 });
    channels = c.channels;
    data.radioChannels = JSON.stringify(c.channels);
  }
  if (b.siteContacts !== undefined) {
    const ids = (await prisma.productionContact.findMany({ where: { productionId: got.event.productionId }, select: { id: true } })).map(c => c.id);
    const c = cleanSiteContacts(b.siteContacts, ids, channels.map(x => x.ch));
    if ("error" in c) return NextResponse.json({ error: c.error }, { status: 400 });
    data.siteContacts = JSON.stringify(c.siteContacts);
  }
  if (!Object.keys(data).length) return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
  await prisma.eventRecord.update({ where: { id: got.event.id }, data });
  return NextResponse.json(await onDayJson(got.event.id, got.v.eventsRole));
}
