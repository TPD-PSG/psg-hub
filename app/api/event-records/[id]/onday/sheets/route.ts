// Events stage 3.1: one day's run sheet. PUT { day, rows?, status?, notes?, copyFrom? } saves it (made the first
// time; copyFrom another day copies that day's rows in); DELETE ?day= removes a draft. Events lead, PMs, directors.
// Stage 3.2: PUT { day, send: true } sends a Ready day to crew phones (again, after a change).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEvent } from "@/lib/events";
import { canEditOnDay, onDayJson } from "@/lib/eventOnDay";
import { cleanRows, RUN_STATUS } from "@/lib/eventOnDayCore";
import { sendRunSheet } from "@/lib/eventPhones";
import { audit } from "@/lib/audit";

const okDay = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T12:00:00Z`));

async function load(id: string) {
  const got = await requireEvent(id);
  if ("error" in got) return got;
  if (!canEditOnDay(got.v.eventsRole)) return { error: NextResponse.json({ error: "Only the events lead, PMs and directors change run sheets" }, { status: 403 }) };
  return got;
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await load((await params).id);
  if ("error" in got) return got.error;
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  if (!okDay(b.day)) return NextResponse.json({ error: "Which day is it for?" }, { status: 400 });
  if (b.send === true) {
    const r = await sendRunSheet(got.event.id, b.day, got.v.userId);
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
    await audit({ area: "productions", action: "event_run_sheet_sent", targetType: "production", targetId: got.event.productionId, productionId: got.event.productionId, label: `Run sheet for ${b.day} sent to ${r.sent} phone${r.sent === 1 ? "" : "s"}` }).catch(() => null);
    return NextResponse.json({ ...(await onDayJson(got.event.id, got.v.eventsRole)), sent: r });
  }
  const data: Record<string, unknown> = { updatedById: got.v.userId };
  if (b.copyFrom !== undefined) {
    if (!okDay(b.copyFrom) || b.copyFrom === b.day) return NextResponse.json({ error: "Pick another day to copy from" }, { status: 400 });
    const from = await prisma.eventRunSheet.findUnique({ where: { eventRecordId_day: { eventRecordId: got.event.id, day: b.copyFrom } } });
    if (!from) return NextResponse.json({ error: "That day has no run sheet to copy" }, { status: 404 });
    const c = cleanRows(JSON.parse(from.rows).map((r: Record<string, unknown>) => ({ ...r, id: undefined })));
    if ("error" in c) return NextResponse.json({ error: c.error }, { status: 400 });
    data.rows = JSON.stringify(c.rows);
    data.status = "draft";
  }
  if (b.rows !== undefined) {
    const c = cleanRows(b.rows);
    if ("error" in c) return NextResponse.json({ error: c.error }, { status: 400 });
    data.rows = JSON.stringify(c.rows);
  }
  if (b.status !== undefined) {
    if (typeof b.status !== "string" || !(b.status in RUN_STATUS)) return NextResponse.json({ error: "Draft or Ready" }, { status: 400 });
    data.status = b.status;
  }
  if (b.notes !== undefined) data.notes = typeof b.notes === "string" ? b.notes.trim().slice(0, 2000) || null : null;
  const where = { eventRecordId_day: { eventRecordId: got.event.id, day: b.day } };
  const had = await prisma.eventRunSheet.findUnique({ where, select: { rows: true } });
  if ((data.status === "ready") && !(data.rows ? JSON.parse(data.rows as string).length : had ? JSON.parse(had.rows).length : 0)) return NextResponse.json({ error: "Add some lines before it's Ready" }, { status: 400 });
  await prisma.eventRunSheet.upsert({ where, update: data, create: { eventRecordId: got.event.id, day: b.day, ...data } });
  return NextResponse.json(await onDayJson(got.event.id, got.v.eventsRole));
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await load((await params).id);
  if ("error" in got) return got.error;
  const day = new URL(req.url).searchParams.get("day");
  if (!okDay(day)) return NextResponse.json({ error: "Which day?" }, { status: 400 });
  const sh = await prisma.eventRunSheet.findUnique({ where: { eventRecordId_day: { eventRecordId: got.event.id, day } } });
  if (!sh) return NextResponse.json({ error: "No run sheet that day" }, { status: 404 });
  if (sh.publishedAt) return NextResponse.json({ error: "It's been sent to phones: set it back to Draft and change it instead" }, { status: 409 });
  await prisma.eventRunSheet.delete({ where: { id: sh.id } });
  return NextResponse.json(await onDayJson(got.event.id, got.v.eventsRole));
}
