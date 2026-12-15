// The calendar's events for one person (14 Dec 2026: moved out of /api/calendar so the calendar feed
// for Outlook and phones gives exactly what the Calendar page shows them).
import { companyLimit, entityWhere } from "@/lib/companyScope";
import { parsePerms } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { parseRun } from "@/lib/crewRun";
import { slotText, ukDay, ukTime, whereLine } from "@/lib/meetingPollsCore";
import { calendarInterviews } from "@/lib/recruitmentRecord";
import { LEAVE_KIND, type LeaveKind } from "@/lib/leave";
import { performanceDates, readOverride, showsText } from "@/lib/performanceCore";


// Stable colour palette per production (cycles through these)
const PROD_COLORS = [
  "#3b82f6", "#8b5cf6", "#10b981", "#f59e0b",
  "#ef4444", "#06b6d4", "#ec4899", "#84cc16",
];



export type CalendarViewer = { id: number | undefined; role: string; permissions: string | null };

export async function calendarEvents(viewer: CalendarViewer): Promise<object[]> {
  const role = viewer.role;
  const userId = viewer.id;
  const perms = parsePerms(viewer.permissions);

  const limit = role !== "admin" && userId ? await companyLimit(userId) : null;
  const where = {
    ...(role !== "admin" && !perms.allProductions && userId ? { team: { some: { userId } } } : {}),
    ...entityWhere(limit), // companies they can see
  };

  const productions = await prisma.production.findMany({
    where,
    select: {
      id: true, name: true, color: true, venue: true, isTour: true, startDate: true, endDate: true,
      venueRef: { select: { name: true, city: true } },
      keyDates: { orderBy: { startDate: "asc" } },
      tourStops: {
        where: { OR: [{ startDate: { not: null } }, { loadInDate: { not: null } }, { performanceStart: { not: null } }] },
        orderBy: { stopNumber: "asc" },
        select: { id: true, stopNumber: true, loadInDate: true, startDate: true, endDate: true, performanceStart: true, performanceEnd: true, notes: true, venue: { select: { name: true, city: true } } },
      },
      performanceSchedule: { select: { weekPattern: true, matineePattern: true, matinee2Pattern: true, showTimes: true } },
      performanceOverrides: { select: { date: true, type: true, time: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  // Tasks: an admin sees them all; anyone else the tasks on productions they can see, plus (PSG staff)
  // tasks not on a production, and always their own (14 Dec 2026: the feed leaves the Hub, so no wider)
  const staff = role === "admin" || role === "member";
  const prodIds = productions.map(p => p.id);
  const tasks = await prisma.task.findMany({
    where: { status: { not: "done" }, dueDate: { not: null },
      ...(role === "admin" ? {} : { OR: [{ productionId: { in: prodIds } }, ...(staff ? [{ productionId: null }] : []), ...(userId ? [{ assigneeUserId: userId }, { createdByUserId: userId }] : [])] }) },
    select: { id: true, title: true, dueDate: true, status: true, productionId: true, assigneeUserId: true, assigneeUser: { select: { name: true } }, production: { select: { name: true } } },
  });

  const events: object[] = [];

  productions.forEach((prod, idx) => {
    const color = (prod as { color?: string | null }).color || PROD_COLORS[idx % PROD_COLORS.length];
    const prodVenue = prod.venueRef ? `${prod.venueRef.name}${prod.venueRef.city ? ` · ${prod.venueRef.city}` : ""}` : (prod.venue ?? undefined);
    prod.keyDates.forEach(kd => {
      events.push({
        id: `kd-${kd.id}`,
        type: "key_date",
        kdType: kd.type,
        title: `${prod.name} — ${kd.label || KEY_DATE_LABELS[kd.type] || kd.type}`,
        production: prod.name,
        productionId: prod.id,
        startDate: kd.startDate,
        endDate: kd.endDate,
        notes: kd.notes,
        color,
        venue: prodVenue,
        href: `/productions/${prod.id}?section=schedule`,
      });
    });
  });

  productions.forEach((prod, idx) => {
    const color = (prod as { color?: string | null }).color || PROD_COLORS[idx % PROD_COLORS.length];
    prod.tourStops.forEach(stop => {
      const venueName = stop.venue?.name ?? "Unknown Venue";
      const city = stop.venue?.city ? ` · ${stop.venue.city}` : "";
      const href = `/productions/${prod.id}?section=tour`;
      const venueLabel = `${venueName}${city}`;
      if (stop.loadInDate) {
        events.push({ id: `tour-li-${stop.id}`, type: "tour_stop", title: `${prod.name} — Load in · ${venueLabel}`, production: prod.name, productionId: prod.id, startDate: stop.loadInDate, endDate: null, notes: stop.notes, color, href, venue: venueLabel });
      }
      if (stop.performanceStart) {
        events.push({ id: `tour-perf-${stop.id}`, type: "tour_stop", title: `${prod.name} · ${venueLabel}`, production: prod.name, productionId: prod.id, startDate: stop.performanceStart, endDate: stop.performanceEnd, notes: stop.notes, color, href, venue: venueLabel });
      }
      if (stop.endDate) {
        events.push({ id: `tour-go-${stop.id}`, type: "tour_stop", title: `${prod.name} — Get out · ${venueLabel}`, production: prod.name, productionId: prod.id, startDate: stop.endDate, endDate: null, notes: stop.notes, color, href, venue: venueLabel });
      }
    });
  });

  // Performance schedule events for non-touring productions
  productions.forEach((prod, idx) => {
    if (prod.isTour) return;
    const color = (prod as { color?: string | null }).color || PROD_COLORS[idx % PROD_COLORS.length];
    // Shows a day, with a second matinee and times (15 Dec 2026): the same rules as the schedule screen
    const sched = prod.performanceSchedule ?? { weekPattern: 0, matineePattern: 0, matinee2Pattern: 0, showTimes: null };
    const hasPattern = !!(sched.weekPattern || sched.matineePattern || sched.matinee2Pattern);
    const hasAddOverrides = prod.performanceOverrides.some(o => readOverride(o.type)?.op === "add");
    if (!hasPattern && !hasAddOverrides) return;

    const prodVenue = prod.venueRef
      ? `${prod.venueRef.name}${prod.venueRef.city ? ` · ${prod.venueRef.city}` : ""}`
      : (prod.venue ?? undefined);
    const href = `/productions/${prod.id}?section=schedule`;

    let openingStrFinal: string | null = null, closingStr: string | null = null;
    if (hasPattern) {
      // Pattern-based: need opening/closing boundaries
      const OPENING_TYPES = ["preview", "press_night", "performance"];
      const openingKd = prod.keyDates.find(k => OPENING_TYPES.includes(k.type));
      const getOutKd = prod.keyDates.find(k => k.type === "get_out");
      const perfWithEnd = prod.keyDates.filter(k => k.type === "performance" && k.endDate);
      const lastPerfKd = perfWithEnd.length > 0 ? perfWithEnd[perfWithEnd.length - 1] : null;
      const anyPerfKd = prod.keyDates.filter(k => k.type === "performance");
      const lastAnyPerfKd = anyPerfKd.length > 0 ? anyPerfKd[anyPerfKd.length - 1] : null;
      const closingKd = getOutKd ?? lastPerfKd ?? lastAnyPerfKd;
      const openingStr = openingKd?.startDate ? new Date(openingKd.startDate).toISOString().slice(0, 10) : null;
      closingStr = closingKd
        ? new Date(closingKd.type === "get_out" ? closingKd.startDate : (closingKd.endDate ?? closingKd.startDate)).toISOString().slice(0, 10)
        : (prod.endDate ? new Date(prod.endDate).toISOString().slice(0, 10) : null);
      openingStrFinal = openingStr ?? (prod.startDate ? new Date(prod.startDate).toISOString().slice(0, 10) : null);
      if (!openingStrFinal || !closingStr) return;
    }
    const dates = performanceDates(sched, prod.performanceOverrides, openingStrFinal, closingStr).map(d => ({
      date: d.date, shows: d.shows,
      evening: d.shows.some(x => x.kind === "evening"), matinee: d.shows.some(x => x.kind !== "evening"),
    }));
    dates.forEach(({ date, evening, matinee, shows }) => {
      const timed = shows.some(x => x.time);
      const label = timed || shows.length > 2 ? ` (${showsText(shows, true)})` : evening && matinee ? " (eve + mat)" : !evening && matinee ? " (matinee only)" : "";
      events.push({
        id: `perf-${prod.id}-${date}`,
        type: "performance",
        title: `${prod.name}${label}`,
        production: prod.name,
        productionId: prod.id,
        startDate: date,
        endDate: null,
        evening,
        matinee,
        color,
        venue: prodVenue,
        href,
      });
    });
  });

  // Crew booked for a run of days from a staffing coster (crew booking part 3): one entry a day per
  // production, on exactly the days they're on. PSG staff only.
  if (role === "admin" || role === "member") {
    const ids = productions.map(p => p.id);
    const booked = ids.length ? await prisma.productionCrew.findMany({ where: { productionId: { in: ids }, runDays: { not: null } }, select: { productionId: true, role: true, runDays: true, crew: { select: { name: true } } } }) : [];
    const byDay = new Map<string, { pid: number; date: string; people: string[] }>();
    for (const b of booked) for (const d of parseRun(b.runDays) ?? []) {
      if (!d.date) continue;
      const k = `${b.productionId}:${d.date}`;
      const e = byDay.get(k) ?? { pid: b.productionId, date: d.date, people: [] };
      e.people.push(`${b.crew.name}${b.role ? ` (${b.role}${d.days !== 1 ? `, ${d.days === 0.5 ? "½" : d.days} day` : ""})` : ""}`);
      byDay.set(k, e);
    }
    productions.forEach((prod, idx) => {
      const color = (prod as { color?: string | null }).color || PROD_COLORS[idx % PROD_COLORS.length];
      for (const e of byDay.values()) {
        if (e.pid !== prod.id) continue;
        events.push({ id: `crew-${prod.id}-${e.date}`, type: "crew", title: `${prod.name} — Crew: ${e.people.length}`, production: prod.name, productionId: prod.id, startDate: e.date, endDate: null, notes: e.people.join(", "), color, href: `/productions/${prod.id}?section=crew` });
      }
    });
  }

  tasks.forEach(t => {
    if (!t.dueDate) return;
    events.push({
      id: `task-${t.id}`,
      type: "task",
      title: t.title,
      production: t.production?.name ?? null,
      productionId: t.productionId,
      startDate: t.dueDate,
      endDate: null,
      color: "#6b7280",
      href: "/tasks",
      personId: t.assigneeUserId,
      personName: t.assigneeUser?.name ?? null,
    });
  });

  // Holidays and leave (14 Dec 2026): PSG staff see everyone's approved leave; their own also while it
  // waits for approval. Only the person themselves (and admins) see the kind; others just see "Away".
  if (staff) {
    const leave = await prisma.leaveRequest.findMany({
      where: { OR: [{ status: "approved" }, ...(userId ? [{ status: "pending", userId }] : [])], endDate: { gte: new Date(Date.now() - 400 * 86400000) }, user: { deactivatedAt: null } },
      select: { id: true, userId: true, kind: true, status: true, startDate: true, endDate: true, startHalf: true, endHalf: true, user: { select: { name: true } } },
    });
    for (const l of leave) events.push(leaveEvent(l, userId, role === "admin"));
  }

  // Meetings set from a meeting poll (stage 2): the organiser's and everyone invited from the Hub
  if (userId) {
    const polls = await prisma.meetingPoll.findMany({
      where: { status: "confirmed", OR: [{ ownerId: userId }, { invitees: { some: { userId } } }] },
      select: { id: true, title: true, lengthMins: true, whereKind: true, whereText: true, videoLink: true, confirmedSlotId: true, productionId: true, production: { select: { name: true } }, slots: { select: { id: true, startAt: true } } },
    });
    for (const p of polls) {
      const slot = p.slots.find(s => s.id === p.confirmedSlotId);
      if (!slot) continue;
      events.push({
        id: `meeting-poll-${p.id}`, type: "meeting", title: `${ukTime(slot.startAt)} ${p.title}`,
        production: p.production?.name ?? null, productionId: p.productionId, startDate: ukDay(slot.startAt), endDate: null,
        notes: `${slotText(slot.startAt, p.lengthMins)} · ${whereLine(p)}`, color: "#22c55e", href: `/meeting-polls/${p.id}`,
      });
    }
  }

  // Recruitment interviews (stage 4): the interviewer's own booked ones
  if (userId && (role === "admin" || role === "member")) {
    for (const i of await calendarInterviews(userId)) {
      events.push({
        id: `rec-interview-${i.id}`, type: "meeting", title: `${ukTime(i.startAt!)} ${i.title}: ${i.applicant.name}`,
        production: null, productionId: null, startDate: ukDay(i.startAt!), endDate: null,
        notes: `${slotText(i.startAt!, i.lengthMins)} · ${i.applicant.job.title} · ${i.where}`, color: "#a855f7", href: `/recruitment/applicants/${i.applicant.id}`,
      });
    }
  }

  return events;
}

const KEY_DATE_LABELS: Record<string, string> = {
  design_presentation: "Design Presentation",
  pre_production: "Pre-Production",
  first_rehearsal: "First Rehearsal",
  rehearsal_period: "Rehearsal Period",
  load_in: "Load In",
  fit_up: "Fit Up",
  technical_rehearsal: "Technical Rehearsal",
  dress_rehearsal: "Dress Rehearsal",
  preview: "Preview",
  press_night: "Press Night",
  performance: "Performance",
  get_out: "Get Out",
  other: "Other",
};

type LeaveRow = { id: number; userId: number; kind: string; status: string; startDate: Date; endDate: Date; startHalf: boolean; endHalf: boolean; user: { name: string } };

/** One leave booking as a calendar entry. Exported for the tests. */
export function leaveEvent(l: LeaveRow, viewerId: number | undefined, isAdmin: boolean) {
  const mine = l.userId === viewerId;
  const kind = mine || isAdmin ? (LEAVE_KIND[l.kind as LeaveKind] ?? "Leave") : "Away";
  const half = [l.startHalf ? "from midday" : null, l.endHalf ? "back at midday" : null].filter(Boolean).join(", ");
  return {
    id: `leave-${l.id}`, type: "leave", title: `${mine ? "You" : l.user.name} — ${kind}${l.status === "pending" ? " (waiting for approval)" : ""}`,
    production: null, productionId: null, startDate: l.startDate.toISOString().slice(0, 10), endDate: l.endDate.toISOString().slice(0, 10),
    notes: half || null, color: "#94a3b8", href: mine ? "/leave" : "/planner", personId: l.userId, personName: l.user.name,
  };
}
