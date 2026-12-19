// Events stage 3.3 (19 Dec 2026, mock-up "On the day": Live issues, "Reported from phones with photos"): the event
// day log. Crew on the event report from their phone (sent later if there's no signal); the events lead, PMs and
// directors add, mark Being dealt with (saying what) and Done. The events team are told of each phone report.
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { saveFile } from "@/lib/storage";
import { londonToday } from "@/lib/today";
import type { PhotoIn } from "@/lib/incidents";

export const londonHm = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/London" });

const SELECT = { id: true, day: true, time: true, text: true, place: true, status: true, action: true, fromPhone: true, reportedById: true, reportedByName: true, doneAt: true, createdAt: true, updatedAt: true, photos: { select: { id: true, name: true }, orderBy: { id: "asc" as const } } };

export async function issuesFor(eventId: number, day?: string | null) {
  const rows = await prisma.eventIssue.findMany({ where: { eventRecordId: eventId, ...(day ? { day } : {}) }, select: SELECT, orderBy: [{ day: "desc" }, { time: "desc" }, { id: "desc" }], take: 500 });
  return rows.map(r => ({ ...r, photos: r.photos.map(p => ({ id: p.id, name: p.name, url: `/api/event-records/${eventId}/issues/photo/${p.id}` })) }));
}

export async function createIssue(eventId: number, p: { text: string; place: string | null; at: Date; byId: number | null; byName: string; fromPhone: boolean; photos: PhotoIn[] }) {
  const issue = await prisma.eventIssue.create({ data: { eventRecordId: eventId, day: londonToday(p.at), time: londonHm(p.at), text: p.text, place: p.place, fromPhone: p.fromPhone, reportedById: p.byId, reportedByName: p.byName } });
  for (const ph of p.photos) {
    const saved = await saveFile("event-issues", ph.name, ph.buffer, ph.mime);
    await prisma.eventIssuePhoto.create({ data: { issueId: issue.id, name: ph.name, mime: ph.mime, fileKey: saved.key, data: saved.base64 ?? "" } });
  }
  if (p.fromPhone) {
    const e = await prisma.eventRecord.findUnique({ where: { id: eventId }, select: { eventsLeadId: true, productionId: true, production: { select: { name: true, team: { select: { userId: true, user: { select: { role: true } } } } } } } });
    if (e) {
      const staff = e.production.team.filter(t => !["crew", "freelancer", "client", "designer"].includes(t.user.role)).map(t => t.userId);
      const to = [...new Set([...(e.eventsLeadId ? [e.eventsLeadId] : []), ...staff])].filter(u => u !== p.byId);
      if (to.length) await notify(to, { kind: "event_issue_reported", title: `Live issue at ${e.production.name}: ${p.text.slice(0, 80)}`, body: [p.place, `Reported by ${p.byName}`, p.photos.length ? `${p.photos.length} photo${p.photos.length === 1 ? "" : "s"}` : null].filter(Boolean).join(" · "), link: `/events/${eventId}?section=onday` }).catch(() => null);
    }
  }
  return issue;
}

/** Their own reports on this event, newest first, for the phone. */
export async function myIssues(eventId: number, userId: number) {
  const rows = await prisma.eventIssue.findMany({ where: { eventRecordId: eventId, reportedById: userId }, orderBy: { id: "desc" }, take: 30, select: { id: true, day: true, time: true, text: true, place: true, status: true, action: true } });
  return rows;
}
