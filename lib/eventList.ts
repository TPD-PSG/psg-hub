// Events (stage 1.1, 19 Dec 2026): the All events page's figures and list, for the page and the API alike.
import { prisma } from "@/lib/prisma";
import { eventWhere, type EventViewer } from "@/lib/events";
import { WON_STATUSES } from "@/lib/eventsCore";
import { eventsTargets } from "@/lib/eventSettings";
import { feeWarning } from "@/lib/eventFeeWarnCore";
import { londonToday } from "@/lib/today";

export async function loadEventList(v: EventViewer, year: number) {
  const rows = await prisma.eventRecord.findMany({
    where: { ...(await eventWhere(v)), production: { ...((await eventWhere(v)).production ?? {}), archived: false } },
    include: { production: { select: { id: true, name: true, color: true, venue: true, startDate: true, endDate: true, venueRef: { select: { name: true, city: true } }, bdClient: { select: { name: true } }, feeStages: { where: { kind: "event" }, select: { amount: true, dueDate: true, paidAt: true, invoice: { select: { status: true, voidedAt: true, paidAt: true } } } } } } },
  });
  const today = londonToday();
  const when = (e: (typeof rows)[number]) => e.liveStart ?? e.production.startDate ?? null;
  const events = rows
    .map(e => ({
      id: e.id, number: e.number, name: e.production.name, color: e.production.color, eventType: e.eventType, status: e.status,
      place: e.production.venueRef ? [e.production.venueRef.name, e.production.venueRef.city].filter(Boolean).join(", ") : e.production.venue,
      bookedVia: e.bookedVia, client: e.production.bdClient?.name ?? null,
      build: e.production.startDate, liveStart: e.liveStart, liveEnd: e.liveEnd, derig: e.production.endDate,
      value: e.value, pmManaged: e.pmManaged, productionId: e.productionId,
      // Stage 4.3: event management fee still due at the build (not for crew)
      feeDue: v.eventsRole === "crew" ? null : (w => (w ? { stage: w.stage, amount: w.amount, text: w.text } : null))(feeWarning({ status: e.status, build: e.production.startDate, end: e.production.endDate ?? e.liveEnd }, e.production.feeStages, today)),
    }))
    // Soonest first; events with no dates yet at the end
    .sort((a, b) => (when(rows.find(r => r.id === a.id)!)?.getTime() ?? Infinity) - (when(rows.find(r => r.id === b.id)!)?.getTime() ?? Infinity));
  const inYear = events.filter(e => { const d = e.liveStart ?? e.build; return d && new Date(d).getUTCFullYear() === year; });
  const won = inYear.filter(e => WON_STATUSES.includes(e.status));
  const figures = {
    confirmed: won.length,
    revenue: won.reduce((s, e) => s + (e.value ?? 0), 0),
    target: (await eventsTargets())[String(year)] ?? null, // Events › Set up › Target (stage 1.5b)
    pipeline: inYear.filter(e => e.status === "pencilled").reduce((s, e) => s + (e.value ?? 0), 0),
    pipelineCount: inYear.filter(e => e.status === "pencilled").length,
  };
  // Coming up: this month and the next six
  const now = new Date();
  const months = Array.from({ length: 7 }, (_, i) => {
    const m = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1));
    const next = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1));
    const items = events.filter(e => {
      const s = e.build ?? e.liveStart, end = e.derig ?? e.liveEnd ?? s;
      return s && e.status !== "cancelled" && new Date(s) < next && new Date(end ?? s) >= m;
    }).map(e => ({ id: e.id, name: e.name, color: e.color, build: e.build, liveStart: e.liveStart, liveEnd: e.liveEnd }));
    return { month: m.toISOString().slice(0, 7), items };
  });
  return { year, events, figures, months };
}
