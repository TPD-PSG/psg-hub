// Events stage 3.3: PUT { status?, action?, text?, place? } changes a live issue; DELETE removes one logged by
// mistake. The events lead, PMs and directors.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEvent } from "@/lib/events";
import { canEditOnDay } from "@/lib/eventOnDay";
import { issuesFor } from "@/lib/eventIssues";
import { ISSUE_STATUS } from "@/lib/eventOnDayCore";

async function load(id: string, iid: string) {
  const got = await requireEvent(id);
  if ("error" in got) return got;
  if (!canEditOnDay(got.v.eventsRole)) return { error: NextResponse.json({ error: "Only the events lead, PMs and directors change issues" }, { status: 403 }) };
  const issue = await prisma.eventIssue.findFirst({ where: { id: Number(iid) || 0, eventRecordId: got.event.id }, select: { id: true, day: true, status: true } });
  if (!issue) return { error: NextResponse.json({ error: "No such issue" }, { status: 404 }) };
  return { ...got, issue };
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string; iid: string }> }) {
  const p = await params;
  const got = await load(p.id, p.iid);
  if ("error" in got) return got.error;
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const data: Record<string, unknown> = {};
  if (b.status !== undefined) {
    if (typeof b.status !== "string" || !(b.status in ISSUE_STATUS)) return NextResponse.json({ error: "Open, Being dealt with or Done" }, { status: 400 });
    data.status = b.status;
    data.doneAt = b.status === "done" ? new Date() : null;
    data.doneById = b.status === "done" ? got.v.userId : null;
  }
  if (b.action !== undefined) data.action = typeof b.action === "string" ? b.action.trim().slice(0, 200) || null : null;
  if (b.text !== undefined) {
    const t = typeof b.text === "string" ? b.text.trim().slice(0, 1000) : "";
    if (!t) return NextResponse.json({ error: "Say what the issue is" }, { status: 400 });
    data.text = t;
  }
  if (b.place !== undefined) data.place = typeof b.place === "string" ? b.place.trim().slice(0, 120) || null : null;
  if (!Object.keys(data).length) return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
  await prisma.eventIssue.update({ where: { id: got.issue.id }, data });
  return NextResponse.json({ issues: await issuesFor(got.event.id, got.issue.day), canEdit: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string; iid: string }> }) {
  const p = await params;
  const got = await load(p.id, p.iid);
  if ("error" in got) return got.error;
  await prisma.eventIssue.delete({ where: { id: got.issue.id } });
  return NextResponse.json({ issues: await issuesFor(got.event.id, got.issue.day), canEdit: true });
}
