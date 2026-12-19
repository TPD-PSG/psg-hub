// Events stage 3.4 (19 Dec 2026, mock-up "Crew hours"): crew hours on an event from phone sign-in (CrewClock on its
// crew bookings): today, this week (all their PSG work, Monday to Sunday) and the check: over 12 h (14 h max), a 1 h
// meal break every 5 h, a 20 min tea break at 3 h. The site team mark breaks as taken. Every 15 minutes the Hub tells
// crew on their phone when a break is due, and the events team when someone passes 12 h or 14 h, once each.
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { londonToday } from "@/lib/today";
import { readPlan } from "@/lib/crewPlanCore";
import { datesOf, readIds } from "@/lib/crewPickCore";
import { HOURS_RULES, breakDue, hm, hoursCheck, weekOf, workedMinutes, type Brk } from "@/lib/eventOnDayCore";

const LIVE_PICK = { notIn: ["quote", "released", "declined"] };

export async function hoursJson(eventId: number, day: string, nowMs = Date.now()) {
  const e = await prisma.eventRecord.findUnique({ where: { id: eventId }, select: { productionId: true } });
  if (!e) return null;
  const picks = await prisma.crewPlanPick.findMany({
    where: { status: LIVE_PICK, crewId: { not: null }, plan: { productionId: e.productionId, isTemplate: false, status: { not: "cancelled" } } },
    select: { id: true, roleId: true, dayIds: true, crewId: true, crew: { select: { id: true, name: true } }, plan: { select: { content: true } }, clocks: { where: { date: day }, select: { id: true, inAt: true, inTime: true, outAt: true, outTime: true } } },
  });
  const wk = weekOf(day);
  const crewIds = [...new Set(picks.map(p => p.crewId!))];
  const weekClocks = crewIds.length ? await prisma.crewClock.findMany({ where: { date: { gte: wk.from, lte: wk.to }, pick: { crewId: { in: crewIds } } }, select: { inAt: true, outAt: true, pick: { select: { crewId: true } } } }) : [];
  const clockIds = picks.flatMap(p => p.clocks.map(c => c.id));
  const breaks = clockIds.length ? await prisma.eventCrewBreak.findMany({ where: { clockId: { in: clockIds } }, orderBy: { at: "asc" } }) : [];
  const rows = [];
  for (const p of picks) {
    const plan = readPlan(p.plan.content);
    const booked = datesOf(plan, readIds(p.dayIds)).includes(day);
    const role = plan.roles.find(r => r.id === p.roleId)?.role ?? "";
    const c = p.clocks[0];
    if (!c && !booked) continue;
    const week = weekClocks.filter(w => w.pick.crewId === p.crewId).reduce((m, w) => m + workedMinutes(w.inAt.getTime(), w.outAt?.getTime() ?? null, nowMs), 0);
    if (!c) { rows.push({ pickId: p.id, crewId: p.crewId!, name: p.crew!.name, role, clockId: null, inTime: null, outTime: null, onShift: false, today: 0, week, todayLabel: "–", weekLabel: hm(week), breaks: [], check: { label: day === londonToday(new Date(nowMs)) ? "Not signed in" : "No sign-in", tone: "plain" as const } }); continue; }
    const mine: (Brk & { id: number; time: string })[] = breaks.filter(b => b.clockId === c.id).map(b => ({ id: b.id, kind: b.kind as Brk["kind"], at: b.at.getTime(), time: b.at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/London" }) }));
    const today = workedMinutes(c.inAt.getTime(), c.outAt?.getTime() ?? null, nowMs);
    const due = c.outAt ? null : breakDue(c.inAt.getTime(), mine, nowMs);
    rows.push({ pickId: p.id, crewId: p.crewId!, name: p.crew!.name, role, clockId: c.id, inTime: c.inTime, outTime: c.outTime, onShift: !c.outAt, today, week, todayLabel: hm(today), weekLabel: hm(week), breaks: mine.map(b => ({ id: b.id, kind: b.kind, time: b.time })), check: hoursCheck(today, due) });
  }
  const order = { bad: 0, warn: 1, good: 2, plain: 3 } as const;
  rows.sort((a, b) => order[a.check.tone] - order[b.check.tone] || b.today - a.today || a.name.localeCompare(b.name));
  return { day, rules: HOURS_RULES, rows, onShift: rows.filter(r => r.onShift).length, alerts: rows.filter(r => r.check.tone === "bad" || r.check.tone === "warn").length };
}

/** The 15-minute check: today's (and last night's) sign-ins on event crew bookings. */
export async function runEventHoursAlerts(nowMs = Date.now()) {
  const today = londonToday(new Date(nowMs)), yesterday = londonToday(new Date(nowMs - 864e5));
  const clocks = await prisma.crewClock.findMany({
    where: { date: { in: [today, yesterday] }, pick: { plan: { production: { eventRecord: { isNot: null } } } } },
    select: { id: true, inAt: true, outAt: true, pick: { select: { crew: { select: { name: true, userId: true } }, plan: { select: { production: { select: { name: true, team: { select: { userId: true, user: { select: { role: true } } } }, eventRecord: { select: { id: true, eventsLeadId: true } } } } } } } } },
  });
  let sent = 0;
  for (const c of clocks) {
    const prod = c.pick.plan.production;
    const ev = prod?.eventRecord;
    if (!prod || !ev) continue;
    const worked = workedMinutes(c.inAt.getTime(), c.outAt?.getTime() ?? null, nowMs);
    const brks = (await prisma.eventCrewBreak.findMany({ where: { clockId: c.id }, select: { kind: true, at: true } })).map(b => ({ kind: b.kind as Brk["kind"], at: b.at.getTime() }));
    const due = c.outAt ? null : breakDue(c.inAt.getTime(), brks, nowMs);
    const once = async (kind: string) => { if (await prisma.eventHoursAlert.findUnique({ where: { clockId_kind: { clockId: c.id, kind } }, select: { id: true } })) return false; try { await prisma.eventHoursAlert.create({ data: { clockId: c.id, kind } }); return true; } catch { return false; } };
    const team = [...new Set([...(ev.eventsLeadId ? [ev.eventsLeadId] : []), ...prod.team.filter(t => !["crew", "freelancer", "client", "designer"].includes(t.user.role)).map(t => t.userId)])];
    const name = c.pick.crew?.name ?? "Crew";
    for (const [lim, kind] of [[HOURS_RULES.max, "over14"], [HOURS_RULES.warn, "over12"]] as const) {
      if (worked >= lim && (await once(kind))) {
        if (team.length) await notify(team, { kind: "event_hours_over", title: `${name} is on ${hm(worked)} at ${prod.name}`, body: kind === "over14" ? "Past the 14 h maximum: stand them down." : "Over 12 h: 14 h is the maximum.", link: `/events/${ev.id}?section=onday` }).catch(() => null);
        sent++;
        break;
      }
    }
    if (due && c.pick.crew?.userId && (await once(due.kind === "tea" ? "tea" : `meal${due.n}`))) {
      await notify([c.pick.crew.userId], { kind: "event_break_due", title: due.kind === "tea" ? "Time for a 20 min tea break" : "Time for your 1 h meal break", body: `${prod.name}: you've been on for ${hm(worked)}. Tell your chief or the site manager.`, link: `/crew-app/event/${ev.id}` }).catch(() => null);
      sent++;
    }
  }
  return sent;
}
