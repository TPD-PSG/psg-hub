// Events stage 3.2 (19 Dec 2026, mock-up "Phone run sheet"): run sheets sent to crew phones (the PSG crew app and
// the PSG Hub app), with radio channels, site contacts and their own shift. Phones show the copy as last sent, so a
// change in the Hub reaches crew only when it's sent again. Crew on an event: booked on a crew booking for it (not
// a quote, let go or declined), or a crew login on its team. They see it until a week after the de-rig.
import { prisma } from "@/lib/prisma";
import { safeJson } from "@/lib/parse";
import { notify } from "@/lib/clientPortal";
import { myShifts } from "@/lib/crewApp";
import { myIssues } from "@/lib/eventIssues";
import { londonToday } from "@/lib/today";
import { eventDayList } from "@/lib/eventSites";
import { dayLabel, type Channel, type RunRow, type SiteContact } from "@/lib/eventOnDayCore";

const LIVE_PICK = { notIn: ["quote", "released", "declined"] };
const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const plusDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
/** The last day crew still see it on their phone: a week after the de-rig (or the last live day). */
export const phoneEndsOn = (derig: string | null) => (derig ? plusDays(derig, 7) : null);

/** The crew on an event's phones: { crewId, userId } for those with a login. */
export async function eventPhoneCrew(productionId: number) {
  const [picks, team] = await Promise.all([
    prisma.crewPlanPick.findMany({ where: { status: LIVE_PICK, plan: { productionId, isTemplate: false, status: { not: "cancelled" } } }, select: { crew: { select: { id: true, userId: true } } } }),
    prisma.productionTeam.findMany({ where: { productionId, user: { role: { in: ["crew", "freelancer"] } } }, select: { userId: true } }),
  ]);
  const teamCrew = team.length ? await prisma.crew.findMany({ where: { userId: { in: team.map(t => t.userId) } }, select: { id: true, userId: true } }) : [];
  const out = new Map<number, { crewId: number; userId: number | null }>();
  for (const c of [...picks.flatMap(p => (p.crew ? [p.crew] : [])), ...teamCrew]) out.set(c.id, { crewId: c.id, userId: c.userId });
  return [...out.values()];
}

/** Events with a run sheet sent, that this crew member is on, until a week after the de-rig. */
async function phoneEventIds(crewId: number, userId: number) {
  const [picks, team] = await Promise.all([
    prisma.crewPlanPick.findMany({ where: { crewId, status: LIVE_PICK, plan: { isTemplate: false, status: { not: "cancelled" }, productionId: { not: null } } }, select: { plan: { select: { productionId: true } } } }),
    prisma.productionTeam.findMany({ where: { userId }, select: { productionId: true } }),
  ]);
  const pids = [...new Set([...picks.map(p => p.plan.productionId!), ...team.map(t => t.productionId)])];
  if (!pids.length) return [];
  const evs = await prisma.eventRecord.findMany({
    where: { productionId: { in: pids }, status: { not: "cancelled" }, runSheets: { some: { publishedAt: { not: null } } } },
    select: { id: true, liveEnd: true, production: { select: { endDate: true } } },
  });
  const today = londonToday();
  return evs.filter(e => { const end = phoneEndsOn(iso(e.production.endDate) ?? iso(e.liveEnd)); return !end || end >= today; }).map(e => e.id);
}

export async function myEvents(crewId: number, userId: number) {
  const ids = await phoneEventIds(crewId, userId);
  if (!ids.length) return [];
  const today = londonToday();
  const evs = await prisma.eventRecord.findMany({
    where: { id: { in: ids } },
    select: { id: true, liveStart: true, liveEnd: true, production: { select: { name: true, startDate: true, endDate: true, venue: true, venueRef: { select: { name: true, city: true } } } }, runSheets: { where: { publishedAt: { not: null } }, select: { day: true, publishedAt: true }, orderBy: { day: "asc" } } },
  });
  return evs.map(e => {
    const p = e.production;
    const next = e.runSheets.find(s => s.day >= today) ?? null;
    return {
      id: e.id, name: p.name, where: p.venueRef ? [p.venueRef.name, p.venueRef.city].filter(Boolean).join(", ") : p.venue,
      first: iso(p.startDate) ?? iso(e.liveStart), last: iso(p.endDate) ?? iso(e.liveEnd),
      sheets: e.runSheets.length, nextDay: next?.day ?? null, today: e.runSheets.some(s => s.day === today),
      lastSent: e.runSheets.reduce<string | null>((m, s) => (s.publishedAt && (!m || s.publishedAt.toISOString() > m) ? s.publishedAt.toISOString() : m), null),
    };
  }).sort((a, b) => (a.nextDay ?? "9").localeCompare(b.nextDay ?? "9"));
}

/** One event for this crew member's phone, or null if they can't see it. */
export async function eventForPhone(crewId: number, userId: number, eventId: number) {
  if (!Number.isInteger(eventId) || !(await phoneEventIds(crewId, userId)).includes(eventId)) return null;
  const e = await prisma.eventRecord.findUnique({
    where: { id: eventId },
    select: { id: true, productionId: true, liveStart: true, liveEnd: true, radioChannels: true, siteContacts: true,
      production: { select: { name: true, startDate: true, endDate: true, venue: true, venueRef: { select: { name: true, city: true } } } },
      runSheets: { where: { publishedAt: { not: null } }, orderBy: { day: "asc" }, select: { day: true, sentRows: true, sentNotes: true, publishedAt: true } } },
  });
  if (!e) return null;
  const p = e.production;
  const phases = await eventDayList({ id: e.id, liveStart: e.liveStart, liveEnd: e.liveEnd, production: p });
  const site = safeJson<SiteContact[]>(e.siteContacts ?? "[]", []);
  const contacts = site.length ? await prisma.productionContact.findMany({ where: { productionId: e.productionId, id: { in: site.map(s => s.contactId) } }, select: { id: true, name: true, role: true, company: true, phone: true } }) : [];
  const picks = await prisma.crewPlanPick.findMany({ where: { crewId, status: LIVE_PICK, plan: { productionId: e.productionId, isTemplate: false, status: { not: "cancelled" } } }, select: { id: true } });
  const mine = picks.length ? (await myShifts(crewId)).shifts.filter(x => picks.some(k => k.id === x.id)) : [];
  return {
    id: e.id, name: p.name, where: p.venueRef ? [p.venueRef.name, p.venueRef.city].filter(Boolean).join(", ") : p.venue,
    first: iso(p.startDate) ?? iso(e.liveStart), last: iso(p.endDate) ?? iso(e.liveEnd), endsOn: phoneEndsOn(iso(p.endDate) ?? iso(e.liveEnd)),
    days: e.runSheets.map(s => ({ day: s.day, label: dayLabel(s.day), phase: phases.find(x => x.day === s.day)?.phase ?? "Event", rows: safeJson<RunRow[]>(s.sentRows ?? "[]", []).map(r => ({ time: r.time, what: r.what, where: r.where, who: r.who, notes: r.notes })), notes: s.sentNotes, sentAt: s.publishedAt!.toISOString() })),
    channels: safeJson<Channel[]>(e.radioChannels ?? "[]", []),
    siteContacts: site.flatMap(sc => { const c = contacts.find(x => x.id === sc.contactId); return c ? [{ name: c.name, role: c.role, company: c.company, phone: c.phone, radio: sc.radio }] : []; }),
    shifts: mine.map(x => ({ id: x.id, role: x.role, days: x.days, cancelled: x.cancelled })),
    myIssues: await myIssues(e.id, userId),
  };
}

/** Send a Ready day to phones: keep this copy for phones and tell the crew on the event. */
export async function sendRunSheet(eventId: number, day: string, byUserId: number) {
  const e = await prisma.eventRecord.findUnique({ where: { id: eventId }, select: { productionId: true, production: { select: { name: true } } } });
  const sh = await prisma.eventRunSheet.findUnique({ where: { eventRecordId_day: { eventRecordId: eventId, day } } });
  if (!e || !sh) return { error: "No run sheet that day", status: 404 } as const;
  if (sh.status !== "ready") return { error: "Mark it Ready before sending it to phones", status: 400 } as const;
  if (!safeJson<RunRow[]>(sh.rows, []).length) return { error: "Add some lines before sending it", status: 400 } as const;
  const again = sh.sentCount > 0;
  await prisma.eventRunSheet.update({ where: { id: sh.id }, data: { publishedAt: new Date(), publishedById: byUserId, sentRows: sh.rows, sentNotes: sh.notes, sentCount: { increment: 1 } } });
  const crew = await eventPhoneCrew(e.productionId);
  const users = crew.map(c => c.userId).filter((u): u is number => !!u && u !== byUserId);
  if (users.length) await notify(users, { kind: "event_run_sheet_sent", title: `${again ? "Updated run sheet" : "Run sheet"}: ${e.production.name}, ${dayLabel(day, false)}`, body: "Open it in the app: it's saved for when there's no signal.", link: `/crew-app/event/${eventId}` }).catch(() => null);
  return { sent: users.length, crew: crew.length, noLogin: crew.filter(c => !c.userId).length };
}
