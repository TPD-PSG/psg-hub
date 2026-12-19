// Events stage 3.3: the event day log. GET ?day= lists live issues (whoever sees "Run sheets and on the day");
// POST { text, place?, photos? } adds one (the events lead, PMs and directors).
import { NextRequest, NextResponse } from "next/server";
import { requireEvent } from "@/lib/events";
import { roleSees } from "@/lib/eventsCore";
import { eventsRules } from "@/lib/eventSettings";
import { canEditOnDay } from "@/lib/eventOnDay";
import { createIssue, issuesFor } from "@/lib/eventIssues";
import { cleanIssue } from "@/lib/eventOnDayCore";
import { readPhotos } from "@/lib/incidents";
import { prisma } from "@/lib/prisma";

const okDay = (d: string | null) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await requireEvent((await params).id);
  if ("error" in got) return got.error;
  if (!roleSees(got.v.eventsRole, "onday", await eventsRules())) return NextResponse.json({ error: "Not for your role" }, { status: 403 });
  const day = new URL(req.url).searchParams.get("day");
  return NextResponse.json({ issues: await issuesFor(got.event.id, okDay(day) ? day : null), canEdit: canEditOnDay(got.v.eventsRole) });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await requireEvent((await params).id);
  if ("error" in got) return got.error;
  if (!canEditOnDay(got.v.eventsRole)) return NextResponse.json({ error: "Only the events lead, PMs and directors log issues here" }, { status: 403 });
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const c = cleanIssue(b);
  if ("error" in c) return NextResponse.json({ error: c.error }, { status: 400 });
  const ph = readPhotos(b.photos);
  if ("error" in ph) return NextResponse.json({ error: ph.error }, { status: 400 });
  const me = await prisma.user.findUnique({ where: { id: got.v.userId }, select: { name: true, email: true } });
  await createIssue(got.event.id, { ...c, at: new Date(), byId: got.v.userId, byName: me?.name || me?.email || "Events team", fromPhone: false, photos: ph.photos });
  return NextResponse.json({ issues: await issuesFor(got.event.id, typeof b.day === "string" && okDay(b.day) ? b.day : null), canEdit: true }, { status: 201 });
}
