// Events stage 5.1 (19 Dec 2026): the Events dashboard, from the events the viewer can open.
import { prisma } from "@/lib/prisma";
import { eventWhere, type EventViewer } from "@/lib/events";
import { eventsTargets } from "@/lib/eventSettings";
import { readWrapJson } from "@/lib/eventWrapCore";
import { dashboard } from "@/lib/eventDashboardCore";

export async function loadDashboard(v: EventViewer, year: number) {
  const where = await eventWhere(v);
  const rows = await prisma.eventRecord.findMany({
    where: { ...where, production: { ...(where.production ?? {}), archived: false } },
    select: { id: true, eventType: true, status: true, value: true, marginTarget: true, closeMargin: true, wrap: true, rebookId: true, liveStart: true, eventsLeadId: true, production: { select: { startDate: true, bdClient: { select: { name: true } } } } },
  });
  const inYear = rows.filter(e => { const d = e.liveStart ?? e.production.startDate; return d && d.getUTCFullYear() === year; });
  const leadIds = [...new Set(inYear.map(e => e.eventsLeadId).filter((x): x is number => x != null))];
  const leads = new Map((await prisma.user.findMany({ where: { id: { in: leadIds } }, select: { id: true, name: true, email: true } })).map(u => [u.id, u.name ?? u.email]));
  const events = inYear.map(e => ({
    id: e.id, eventType: e.eventType, status: e.status, value: e.value, marginTarget: e.marginTarget, closeMargin: e.closeMargin,
    clientScore: readWrapJson(e.wrap).clientScore, rebooked: e.rebookId != null, client: e.production.bdClient?.name ?? null,
    lead: e.eventsLeadId != null ? leads.get(e.eventsLeadId) ?? null : null,
  }));
  return { year, ...dashboard(events, (await eventsTargets())[String(year)] ?? null) };
}
