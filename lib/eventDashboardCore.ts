// Events stage 5.1 (19 Dec 2026, mock-up "Events dashboard"): the year's revenue, margin, client score and
// re-bookings, by event type, client and events lead. Pure rules, shared with the tests.
import { TYPE_GROUPS, WON_STATUSES, typeGroup } from "./eventsCore.ts";

export type DashEvent = {
  id: number; eventType: string; status: string; value: number | null; marginTarget: number | null;
  closeMargin: number | null; clientScore: number | null; rebooked: boolean; client: string | null; lead: string | null;
};

const r1 = (n: number) => Math.round(n * 10) / 10;
const avg = (xs: number[]) => (xs.length ? r1(xs.reduce((t, x) => t + x, 0) / xs.length) : null);

function group(events: DashEvent[]) {
  const won = events.filter(e => WON_STATUSES.includes(e.status));
  const closed = won.filter(e => e.closeMargin != null);
  return {
    events: won.length,
    revenue: Math.round(won.reduce((t, e) => t + (e.value ?? 0), 0)),
    margin: avg(closed.map(e => e.closeMargin!)),
    score: avg(won.filter(e => e.clientScore != null).map(e => e.clientScore!)),
  };
}

export function dashboard(events: DashEvent[], target: number | null) {
  const won = events.filter(e => WON_STATUSES.includes(e.status));
  const all = group(events);
  const finished = won.filter(e => e.status === "wrap" || e.status === "closed");
  const targets = won.filter(e => e.marginTarget != null).map(e => e.marginTarget!);
  const by = (key: (e: DashEvent) => string | null, fallback: string) => {
    const names = [...new Set(won.map(e => key(e) ?? fallback))];
    return names.map(name => ({ name, ...group(won.filter(e => (key(e) ?? fallback) === name)) })).sort((a, b) => b.revenue - a.revenue);
  };
  return {
    revenue: all.revenue, target, toTarget: target != null ? Math.max(0, Math.round(target - all.revenue)) : null,
    margin: all.margin, marginTarget: avg(targets), marginFrom: won.filter(e => e.closeMargin != null).length,
    score: all.score, scoreFrom: won.filter(e => e.clientScore != null).length,
    rebooked: finished.length ? Math.round((finished.filter(e => e.rebooked).length / finished.length) * 100) : null, rebookFrom: finished.length,
    byType: TYPE_GROUPS.map(g => ({ key: g.key, name: g.label, ...group(won.filter(e => typeGroup(e.eventType) === g.key)) })),
    byClient: by(e => e.client, "No client set").slice(0, 12),
    byLead: by(e => e.lead, "No events lead"),
  };
}
