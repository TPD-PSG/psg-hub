// Events stage 3.7: the event's public info page. GET for whoever sees "Run sheets and on the day"; changes by the
// events lead, PMs and directors: PUT { part, ... } edits a part, PUT { live } switches the page on or off (making
// its link the first time), PUT { newLink: true } gives it a new link; POST { text } posts a last-minute update;
// DELETE ?update= takes one off.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEvent } from "@/lib/events";
import { roleSees } from "@/lib/eventsCore";
import { eventsRules } from "@/lib/eventSettings";
import { canEditOnDay } from "@/lib/eventOnDay";
import { audit } from "@/lib/audit";
import { safeJson } from "@/lib/parse";
import { mapDocs, newPublicCode, publicJson, saveInfo } from "@/lib/eventPublic";
import { MAX_UPDATES, patchPart, readInfo } from "@/lib/eventPublicCore";

async function load(id: string, edit: boolean) {
  const got = await requireEvent(id);
  if ("error" in got) return got;
  if (!roleSees(got.v.eventsRole, "onday", await eventsRules())) return { error: NextResponse.json({ error: "Public info isn't part of your events role" }, { status: 403 }) };
  if (edit && !canEditOnDay(got.v.eventsRole)) return { error: NextResponse.json({ error: "Only the events lead, PMs and directors can change the public page" }, { status: 403 }) };
  const rec = await prisma.eventRecord.findUnique({ where: { id: got.event.id }, select: { publicInfo: true, publicCode: true } });
  return { ...got, info: readInfo(safeJson(rec?.publicInfo ?? null, {})), code: rec?.publicCode ?? null };
}
const out = (g: { event: { id: number; productionId: number }; v: { eventsRole: Parameters<typeof canEditOnDay>[0] } }, status = 200) =>
  publicJson(g.event.id, g.event.productionId, canEditOnDay(g.v.eventsRole)).then(j => NextResponse.json(j, { status }));

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await load((await params).id, false);
  if ("error" in got) return got.error;
  return out(got);
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await load((await params).id, true);
  if ("error" in got) return got.error;
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  if (b.live !== undefined || b.newLink === true) {
    const live = b.live === undefined ? got.info.live : b.live === true;
    const code = b.newLink === true || (live && !got.code) ? newPublicCode() : got.code;
    await prisma.eventRecord.update({ where: { id: got.event.id }, data: { publicInfo: JSON.stringify({ ...got.info, live }), publicCode: code } });
    await audit({ area: "productions", action: b.newLink === true ? "event_public_new_link" : live ? "event_public_on" : "event_public_off", targetType: "production", targetId: got.event.productionId, label: "Event public info page", productionId: got.event.productionId });
    return out(got);
  }
  const docIds = (await mapDocs(got.event.productionId)).map(d => d.id);
  const r = patchPart(got.info, b, docIds);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  await saveInfo(got.event.id, r.info);
  return out(got);
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await load((await params).id, true);
  if ("error" in got) return got.error;
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const text = typeof b.text === "string" ? b.text.trim().slice(0, 500) : "";
  if (!text) return NextResponse.json({ error: "Write the update" }, { status: 400 });
  const updates = [{ id: newPublicCode().slice(0, 10), at: new Date().toISOString(), text }, ...got.info.updates].slice(0, MAX_UPDATES);
  await saveInfo(got.event.id, { ...got.info, updates });
  return out(got, 201);
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await load((await params).id, true);
  if ("error" in got) return got.error;
  const uid = new URL(req.url).searchParams.get("update");
  if (!got.info.updates.some(u => u.id === uid)) return NextResponse.json({ error: "No such update" }, { status: 404 });
  await saveInfo(got.event.id, { ...got.info, updates: got.info.updates.filter(u => u.id !== uid) });
  return out(got);
}
