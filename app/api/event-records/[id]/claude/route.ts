// Events stage 5.3: ✦ Ask Claude on an event. GET the drafts; POST { task, question? } asks Claude and keeps the answer
// as a draft. The events team, Finance and directors (not crew), for tasks in sections their role sees.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireEvent } from "@/lib/events";
import { eventsRules } from "@/lib/eventSettings";
import { roleSees } from "@/lib/eventsCore";
import { allowUse } from "@/lib/rate-limit";
import { generateText, ClaudeOutputError } from "@/lib/claude";
import { eventFacts } from "@/lib/eventClaude";
import { SYSTEM, TASKS, prompt, readAsk } from "@/lib/eventClaudeCore";

type P = { params: Promise<{ id: string }> };
const KEEP = 60;

async function load(id: string) {
  const got = await requireEvent(id);
  if ("error" in got) return got;
  if (!got.v.eventsRole || got.v.eventsRole === "crew") return { error: NextResponse.json({ error: "Ask Claude is for the events team, Finance and directors" }, { status: 403 }) };
  return got;
}

async function list(eventId: number) {
  return prisma.eventDraft.findMany({ where: { eventRecordId: eventId }, orderBy: { createdAt: "desc" }, take: 30 });
}

export async function GET(_req: NextRequest, { params }: P) {
  const got = await load((await params).id);
  if ("error" in got) return got.error;
  const rules = await eventsRules();
  const tasks = Object.entries(TASKS).filter(([, t]) => roleSees(got.v.eventsRole, t.needs, rules)).map(([key, t]) => ({ key, label: t.label, line: t.line }));
  return NextResponse.json({ tasks, drafts: await list(got.event.id) });
}

export async function POST(req: NextRequest, { params }: P) {
  const got = await load((await params).id);
  if ("error" in got) return got.error;
  const a = readAsk(((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>);
  if ("error" in a) return NextResponse.json({ error: a.error }, { status: 400 });
  if (!roleSees(got.v.eventsRole, TASKS[a.task].needs, await eventsRules())) return NextResponse.json({ error: "That part of the event isn't in your events role" }, { status: 403 });
  if (!allowUse(`event-claude:${got.v.userId}`, 30, 3600e3)) return NextResponse.json({ error: "That's a lot of asks this hour. Try again a bit later." }, { status: 429 });
  const facts = await eventFacts(got.event.id, got.v.eventsRole);
  if (!facts) return NextResponse.json({ error: "Not found" }, { status: 404 });
  let text: string;
  try {
    text = (await generateText({ feature: `event-claude-${a.task}`, model: "claude-opus-5-5", effort: "low", maxTokens: a.task === "emp" || a.task === "ra" ? 4000 : 2000, system: SYSTEM, content: [{ type: "text", text: prompt(a.task, facts, a.question) }] })).trim();
  } catch (err) {
    return NextResponse.json({ error: err instanceof ClaudeOutputError ? err.message : "Claude couldn't answer just now. Try again." }, { status: 502 });
  }
  if (!text) return NextResponse.json({ error: "Claude didn't write anything. Try again." }, { status: 502 });
  const me = (await auth())?.user?.name ?? "Someone";
  const made = await prisma.eventDraft.create({ data: { eventRecordId: got.event.id, task: a.task, question: a.question, text: text.slice(0, 40000), createdById: got.v.userId, createdByName: me } });
  // Keep the newest drafts per event
  const old = await prisma.eventDraft.findMany({ where: { eventRecordId: got.event.id }, orderBy: { createdAt: "desc" }, skip: KEEP, select: { id: true } });
  if (old.length) await prisma.eventDraft.deleteMany({ where: { id: { in: old.map(o => o.id) } } });
  return NextResponse.json({ draft: made, drafts: await list(got.event.id) }, { status: 201 });
}
