// Events stage 3.2 (19 Dec 2026): one event on a crew phone: the run sheets as sent, radio channels, site
// contacts and their own shift. Saved on the phone for no signal.
// Stage 3.3: POST { do: "issue", text, place?, photos?, reportedAt? } reports a live issue (sent later with no
// signal, so reportedAt keeps the time they saw it).
import { NextResponse } from "next/server";
import { crewAppUser } from "@/lib/crewApp";
import { eventForPhone } from "@/lib/eventPhones";
import { createIssue } from "@/lib/eventIssues";
import { cleanIssue, issueWhen } from "@/lib/eventOnDayCore";
import { readPhotos } from "@/lib/incidents";
import { allowUse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  const e = await eventForPhone(u.crew.id, u.userId, Number((await params).id));
  if (!e) return NextResponse.json({ error: "This event isn't on your phone" }, { status: 404 });
  return NextResponse.json(e);
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  const id = Number((await params).id);
  if (!(await eventForPhone(u.crew.id, u.userId, id))) return NextResponse.json({ error: "This event isn't on your phone" }, { status: 404 });
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  if (b.do !== "issue") return NextResponse.json({ error: "Not something the app can do here" }, { status: 400 });
  if (!allowUse(`event-issue:${u.userId}`, 30, 60 * 60_000)) return NextResponse.json({ error: "That's a lot of reports: call the site manager instead" }, { status: 429 });
  const c = cleanIssue(b);
  if ("error" in c) return NextResponse.json({ error: c.error }, { status: 400 });
  const ph = readPhotos(b.photos);
  if ("error" in ph) return NextResponse.json({ error: ph.error }, { status: 400 });
  const issue = await createIssue(id, { ...c, at: issueWhen(b.reportedAt), byId: u.userId, byName: u.crew.name, fromPhone: true, photos: ph.photos });
  return NextResponse.json({ ok: true, id: issue.id, time: issue.time }, { status: 201 });
}
