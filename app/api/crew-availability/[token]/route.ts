// Availability checks (8 Dec 2026): someone's private link to say which days they're free for a role
// on a crew booking (no login). GET what's being asked; POST the days they can do and a note. The PM
// is told. Nothing's booked by answering. No rates or costs.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readPlan } from "@/lib/crewPlanCore";
import { pickLines } from "@/lib/crewPicks";
import { dayWords, tellPmAvail } from "@/lib/crewAvail";
import { answerWords, cleanFree, readDayIds, readFree } from "@/lib/crewAvailCore";
import { londonToday } from "@/lib/today";

const load = (token: string) => (/^[A-Za-z0-9_-]{20,64}$/.test(token) ? prisma.crewAvailAsk.findUnique({
  where: { token },
  include: { crew: { select: { name: true } }, plan: { select: { id: true, name: true, content: true, status: true, pmId: true, createdById: true, venueText: true, venue: { select: { name: true, city: true } }, entity: { select: { name: true } } } } },
}) : null);
type Row = NonNullable<Awaited<ReturnType<typeof load>>>;

function view(a: Row) {
  const content = readPlan(a.plan.content);
  const asked = readDayIds(a.dayIds).filter(id => content.days.some(d => d.id === id));
  const free = readFree(a.freeDayIds);
  const today = londonToday();
  const dated = content.days.filter(d => asked.includes(d.id));
  const past = dated.length > 0 && dated.every(d => d.date && d.date < today);
  const v = a.plan.venue;
  return {
    name: a.crew.name.split(/\s+/)[0],
    canAnswer: a.plan.status !== "cancelled" && !past && asked.length > 0,
    message: a.plan.status === "cancelled" ? "This job has been cancelled, so there's nothing to answer." : past ? "These days have gone." : null,
    answered: a.answeredAt ? answerWords(content, asked, free, dayWords) : null, note: a.note,
    job: {
      role: content.roles.find(r => r.id === a.roleId)?.role ?? "Crew", name: a.plan.name,
      where: v ? `${v.name}${v.city ? `, ${v.city}` : ""}` : a.plan.venueText,
      company: a.plan.entity?.name ?? "Production Solutions Group",
      days: dated.map(d => ({ id: d.id, line: pickLines(content, a.roleId, [d.id])[0] ?? (d.date ? dayWords(d.date) : d.label || "A day"), free: free ? free.includes(d.id) : null })),
    },
  };
}

const gone = () => NextResponse.json({ error: "This link isn't right, or the question has been withdrawn" }, { status: 404 });

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const a = await load((await params).token);
  return a ? NextResponse.json(view(a)) : gone();
}

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const a = await load((await params).token);
  if (!a) return gone();
  const v = view(a);
  if (!v.canAnswer) return NextResponse.json({ error: v.message ?? "This can't be answered now" }, { status: 409 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const c = cleanFree(v.job.days.map(d => d.id), b.freeDayIds);
  if ("error" in c) return NextResponse.json({ error: c.error }, { status: 400 });
  const note = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 500) : null;
  const saved = await prisma.crewAvailAsk.update({ where: { id: a.id }, data: { freeDayIds: JSON.stringify(c.data), note, answeredAt: new Date() } });
  await tellPmAvail(a.plan, saved, a.crew.name);
  return NextResponse.json(view((await load(a.token))!));
}
