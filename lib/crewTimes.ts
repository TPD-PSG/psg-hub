// Replacing TeamTrack, stage 4b part 1 (7 Dec 2026): worked times on the server. Crew check each day
// they've worked in the app (agreed, or queried with their times and why); the booking's PM is told of
// queries; the PM confirms each day (changing it if need be), and when every day of a place is
// confirmed, the place moves to Times confirmed. The rules are in lib/crewTimesCore.ts.
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { readPlan } from "@/lib/crewPlanCore";
import { readIds } from "@/lib/crewPickCore";
import { pickName, PICK_INCLUDE } from "@/lib/crewPicks";
import { bookedTimes, pickDays, timesText, type TimeRow, type Worked } from "@/lib/crewTimesCore";
import { CLOCK_SELECT, clockForPm } from "@/lib/crewClock";
import { londonToday } from "@/lib/today";

/** Places whose times can be checked: booked (not a pencil), on a live booking. */
export const TIMED = ["confirmed", "sheet_sent", "times_confirmed"];
const TIME_SELECT = { date: true, call: true, end: true, splitCall: true, splitEnd: true, status: true, note: true } as const;
const today = () => londonToday();

/** The crew app's "Check your times": every worked day on their places, newest first, last 8 weeks. */
export async function myTimes(crewId: number, now = today()) {
  const since = new Date(Date.parse(`${now}T00:00:00Z`) - 56 * 86_400_000).toISOString().slice(0, 10);
  const picks = await prisma.crewPlanPick.findMany({
    where: { crewId, status: { in: TIMED }, plan: { isTemplate: false, status: { not: "cancelled" } } },
    select: { id: true, roleId: true, dayIds: true, status: true, times: { select: TIME_SELECT }, plan: { select: { name: true, content: true } } },
  });
  const days = picks.flatMap(k => {
    const content = readPlan(k.plan.content);
    const role = content.roles.find(r => r.id === k.roleId)?.role ?? "Crew";
    return pickDays(content, k.roleId, readIds(k.dayIds), k.times, now).days
      .filter(d => d.state !== "coming" && d.date >= since)
      .map(d => ({ pickId: k.id, job: k.plan.name, role, ...d }));
  }).sort((a, b) => b.date.localeCompare(a.date) || a.job.localeCompare(b.job));
  return { toCheck: days.filter(d => d.state === "to_check"), sent: days.filter(d => d.state !== "to_check") };
}

/** Their own place and day, if it can still be checked (worked, not yet confirmed). */
async function ownDay(crewId: number, pickId: number, date: string) {
  const k = await prisma.crewPlanPick.findFirst({
    where: { id: pickId, crewId, status: { in: TIMED }, plan: { isTemplate: false, status: { not: "cancelled" } } },
    include: { ...PICK_INCLUDE, times: { where: { date }, select: { id: true, status: true } }, plan: { select: { id: true, name: true, content: true, pmId: true, createdById: true } } },
  });
  if (!k) return { error: "That isn't one of your jobs" as const };
  const content = readPlan(k.plan.content);
  const day = content.days.find(d => d.date === date && readIds(k.dayIds).includes(d.id));
  if (!day) return { error: "You aren't on that day" as const };
  if (date > today()) return { error: "You can check your times once you've worked the day" as const };
  if (k.times[0]?.status === "confirmed") return { error: "Those times are already confirmed: call the office if they're wrong" as const };
  return { k, content, day };
}

/** Crew: "Times are right" (the booked times) or a query with what they worked and why. */
export async function checkTimes(crewId: number, pickId: number, date: string, answer: { ok: true } | { worked: Worked; note: string }) {
  const f = await ownDay(crewId, pickId, date);
  if ("error" in f) return f;
  const { k, content, day } = f;
  let worked: Worked, status: "agreed" | "queried", note: string | null = null;
  if ("ok" in answer) {
    const b = bookedTimes(content, k.roleId, day.id);
    if (!b) return { error: "There are no booked times for that day: put the times you worked" as const };
    worked = b; status = "agreed";
  } else {
    worked = answer.worked; status = "queried"; note = answer.note;
  }
  const data = { call: worked.call, end: worked.end, splitCall: worked.split?.call ?? null, splitEnd: worked.split?.end ?? null, status, note, sentAt: new Date() };
  await prisma.crewPickTime.upsert({ where: { pickId_date: { pickId: k.id, date } }, create: { pickId: k.id, date, ...data }, update: data });
  if (status === "queried") {
    const to = k.plan.pmId ?? k.plan.createdById;
    if (to) await notify([to], { kind: "crew_booking_answered", title: `${pickName(k)} queried their times on ${k.plan.name} (${date})`, body: `Worked ${timesText(worked)}${note ? `: ${note}` : ""}`, link: `/crew/bookings/${k.plan.id}#times` }).catch(() => null);
  }
  return { ok: true as const };
}

/** The PM's times table for a booking: everyone booked, each worked day and where it is. */
export async function planTimes(planId: number, now = today()) {
  const plan = await prisma.crewPlan.findUnique({ where: { id: planId }, select: { content: true, picks: { where: { status: { in: TIMED } }, include: { ...PICK_INCLUDE, times: { select: TIME_SELECT }, clocks: { select: CLOCK_SELECT } } } } });
  if (!plan) return null;
  const content = readPlan(plan.content);
  const order = (id: string) => content.roles.findIndex(r => r.id === id);
  const people = plan.picks.sort((a, b) => order(a.roleId) - order(b.roleId) || pickName(a).localeCompare(pickName(b))).map(k => {
    const s = pickDays(content, k.roleId, readIds(k.dayIds), k.times as TimeRow[], now);
    // Clocked days show with their clock (a day clocked in today shows before it's "worked")
    const days = s.days.filter(d => d.state !== "coming" || k.clocks.some(c => c.date === d.date)).map(d => ({ ...d, clock: clockForPm(k.clocks.find(c => c.date === d.date)) }));
    return { pickId: k.id, name: pickName(k), role: content.roles.find(r => r.id === k.roleId)?.role ?? "Crew", status: k.status, ...s, days };
  });
  return { people, waiting: people.reduce((a, p) => a + p.waiting, 0), toCheck: people.reduce((a, p) => a + p.toCheck, 0) };
}

/**
 * PM: confirm one day (with the times they settle on, or what the person sent, or the booked times),
 * or every agreed day on the booking. A place with every worked day confirmed moves to Times confirmed.
 */
export async function confirmTimes(planId: number, byId: number, what: { all: true } | { pickId: number; date: string; worked: Worked | null }) {
  const plan = await prisma.crewPlan.findUnique({ where: { id: planId }, select: { content: true, picks: { where: { status: { in: TIMED } }, select: { id: true, roleId: true, dayIds: true, status: true, times: { select: { ...TIME_SELECT, id: true } } } } } });
  if (!plan) return { error: "Not found" as const };
  const content = readPlan(plan.content);
  const now = today(), stamp = { status: "confirmed", confirmedById: byId, confirmedAt: new Date() };
  const touched = new Set<number>();
  if ("all" in what) {
    for (const k of plan.picks) for (const t of k.times) if (t.status === "agreed") { await prisma.crewPickTime.update({ where: { id: t.id }, data: stamp }); touched.add(k.id); }
  } else {
    const k = plan.picks.find(x => x.id === what.pickId);
    const day = k && content.days.find(d => d.date === what.date && readIds(k.dayIds).includes(d.id));
    if (!k || !day) return { error: "They aren't booked on that day" as const };
    if (what.date > now) return { error: "That day hasn't happened yet" as const };
    const sent = k.times.find(t => t.date === what.date);
    const w = what.worked ?? (sent ? { call: sent.call, end: sent.end, split: sent.splitCall && sent.splitEnd ? { call: sent.splitCall, end: sent.splitEnd } : null } : bookedTimes(content, k.roleId, day.id));
    if (!w) return { error: "Put the times they worked" as const };
    const data = { call: w.call, end: w.end, splitCall: w.split?.call ?? null, splitEnd: w.split?.end ?? null, ...stamp };
    await prisma.crewPickTime.upsert({ where: { pickId_date: { pickId: k.id, date: what.date } }, create: { pickId: k.id, date: what.date, ...data }, update: data });
    touched.add(k.id);
  }
  // Every worked day confirmed (and none still to come): Times confirmed
  for (const id of touched) {
    const k = await prisma.crewPlanPick.findUnique({ where: { id }, select: { roleId: true, dayIds: true, status: true, times: { select: TIME_SELECT } } });
    if (!k || k.status === "times_confirmed") continue;
    const s = pickDays(content, k.roleId, readIds(k.dayIds), k.times, now);
    if (s.allConfirmed) await prisma.crewPlanPick.update({ where: { id }, data: { status: "times_confirmed" } });
  }
  return { ok: true as const, confirmed: touched.size };
}
