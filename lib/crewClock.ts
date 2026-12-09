// Replacing TeamTrack, stage 5a (7 Dec 2026): clocking in and out on the server. Someone booked on a
// day (confirmed or sheet sent, on a live booking) clocks in from 30 minutes before their call and out
// at the end, with where they were if the phone allows. Clocking out fills their worked times (as
// agreed by them) unless the PM has already confirmed the day. Rules: lib/crewClockCore.ts.
// Stage 5c: when there's a briefing (the standard one and/or the booking's extras), clocking in needs
// their sign-off for that day; the words they signed and their typed name are kept on the clock.
import { prisma } from "@/lib/prisma";
import { readPlan, type PlanContent } from "@/lib/crewPlanCore";
import { readIds } from "@/lib/crewPickCore";
import { bookedTimes } from "@/lib/crewTimesCore";
import { clockState, ukNow, workedFromClock, readWhere, mapLink, type ClockRow } from "@/lib/crewClockCore";
import { briefingFor, readSignOff } from "@/lib/crewBriefingCore";
import { standardBriefing } from "@/lib/crewPay";

/** Places that can clock in: booked and sent, not yet signed off for pay. */
const CLOCKABLE = ["confirmed", "sheet_sent"];
export const CLOCK_SELECT = { date: true, inTime: true, outTime: true, inNoLocation: true, outNoLocation: true, inLat: true, inLng: true, outLat: true, outLng: true, briefingName: true, briefingAt: true, briefingText: true, inSentAt: true, outSentAt: true } as const;

/** Someone's days on a place, with the booked times (for the clock). */
const daysOf = (content: PlanContent, roleId: string, dayIds: string[]) =>
  content.days.filter(d => dayIds.includes(d.id) && d.date).map(d => ({ dayId: d.id, date: d.date!, booked: bookedTimes(content, roleId, d.id) }));

/** The job page's clock: null when they've no day to clock today, or the place can't clock. */
export function clockView(k: { status: string; roleId: string; dayIds: string; plan: { status: string } }, content: PlanContent, clocks: ClockRow[], at = new Date(), briefing = "") {
  if (!CLOCKABLE.includes(k.status) || k.plan.status === "cancelled") return null;
  const st = clockState(daysOf(content, k.roleId, readIds(k.dayIds)), clocks, ukNow(at));
  // The briefing to sign, shown only when they can clock in
  return st && { ...st, briefing: st.canIn && briefing ? briefing : null };
}

/** Clock in or out on one of their own places. */
export async function clock(crewId: number, pickId: number, action: "in" | "out", where: ReturnType<typeof readWhere>, at = new Date(), signOff?: unknown, sentAt: Date | null = null) {
  const k = await prisma.crewPlanPick.findFirst({
    where: { id: pickId, crewId, plan: { isTemplate: false } },
    select: { id: true, status: true, roleId: true, dayIds: true, plan: { select: { status: true, content: true, briefing: true } }, clocks: { select: { id: true, ...CLOCK_SELECT } }, times: { select: { date: true, status: true } } },
  });
  if (!k) return { error: "That isn't one of your jobs" as const, status: 404 };
  const content = readPlan(k.plan.content);
  const briefing = briefingFor(await standardBriefing(), k.plan.briefing);
  const state = clockView(k, content, k.clocks, at, briefing);
  if (!state) return { error: "You haven't a shift on this job to clock today" as const, status: 400 };
  const now = ukNow(at);
  if (action === "in") {
    if (!state.canIn) return { error: state.wait ?? "You've already clocked in for this day", status: 400 };
    let signed: { briefingText: string; briefingName: string; briefingAt: Date } | null = null;
    if (briefing) {
      const s = readSignOff(signOff);
      if ("error" in s) return { error: s.error, status: 400, briefing };
      signed = { briefingText: briefing, briefingName: s.name, briefingAt: at };
    }
    await prisma.crewClock.create({ data: { pickId: k.id, date: state.date, inAt: at, inTime: now.time, inLat: where.lat, inLng: where.lng, inAccuracy: where.accuracy, inNoLocation: where.noLocation, inSentAt: sentAt, ...signed } });
  } else {
    if (!state.canOut) return { error: state.inTime ? "You've already clocked out" : "Clock in first", status: 400 };
    const c = k.clocks.find(x => x.date === state.date)!;
    await prisma.crewClock.update({ where: { id: c.id }, data: { outAt: at, outTime: now.time, outLat: where.lat, outLng: where.lng, outAccuracy: where.accuracy, outNoLocation: where.noLocation, outSentAt: sentAt } });
    // Their worked times from the clock, for the PM to confirm (not over a day the PM has confirmed)
    const day = content.days.find(d => d.id === state.dayId);
    const worked = workedFromClock(day ? bookedTimes(content, k.roleId, day.id) : null, c.inTime, now.time);
    const confirmed = k.times.some(t => t.date === state.date && t.status === "confirmed");
    if (worked && !confirmed) {
      const data = { call: worked.call, end: worked.end, splitCall: null, splitEnd: null, status: "agreed", note: null, sentAt: at };
      await prisma.crewPickTime.upsert({ where: { pickId_date: { pickId: k.id, date: state.date } }, create: { pickId: k.id, date: state.date, ...data }, update: data });
    }
  }
  const clocks = await prisma.crewClock.findMany({ where: { pickId: k.id }, select: CLOCK_SELECT });
  return { ok: true as const, clock: clockView(k, content, clocks, at, briefing) };
}

/** What the PM sees of a day's clock: in and out, map links, and a flag if location was refused. */
export const clockForPm = (c: ClockRow | undefined) => (c ? {
  inTime: c.inTime, outTime: c.outTime, noLocation: c.inNoLocation || (!!c.outTime && c.outNoLocation),
  sentLater: !!c.inSentAt || !!c.outSentAt, // pressed with no signal, sent later from the phone app
  inMap: mapLink(c.inLat, c.inLng), outMap: mapLink(c.outLat, c.outLng),
  briefing: c.briefingName ? { name: c.briefingName, at: c.briefingAt?.toISOString() ?? null, text: c.briefingText ?? "" } : null,
} : null);
