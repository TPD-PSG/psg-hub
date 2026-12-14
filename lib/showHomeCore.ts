// The show home card (14 Dec 2026): the production's next key date and how far away it is.
// Pure, so the test runs it without a server.
import { KEY_DATE_WORDS } from "./askDataCore.ts";

export type KeyDateIn = { type: string; label: string | null; startDate: Date | string; endDate: Date | string | null };
export type NextKeyDate = { label: string; start: string; end: string | null; daysAway: number; on: boolean };

const DAY = 86_400_000;
const dayStart = (d: Date | string) => { const x = new Date(d); return Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()); };

/** The first key date that hasn't finished yet: one on now (between its start and end) counts, with daysAway 0. */
export function nextKeyDate(dates: KeyDateIn[], now: Date = new Date()): NextKeyDate | null {
  const today = dayStart(now);
  const live = dates
    .filter(d => dayStart(d.endDate ?? d.startDate) >= today)
    .sort((a, b) => dayStart(a.startDate) - dayStart(b.startDate));
  const d = live[0];
  if (!d) return null;
  const start = dayStart(d.startDate);
  return {
    label: d.label?.trim() || KEY_DATE_WORDS[d.type] || "Key date",
    start: new Date(d.startDate).toISOString(), end: d.endDate ? new Date(d.endDate).toISOString() : null,
    daysAway: Math.max(0, Math.round((start - today) / DAY)), on: start <= today,
  };
}

/** "Today", "Tomorrow", "In 5 days", "In 3 weeks", "On now". */
export function countdown(n: NextKeyDate): string {
  if (n.on && n.end && dayStart(n.end) > dayStart(n.start)) return "On now";
  if (n.daysAway === 0) return "Today";
  if (n.daysAway === 1) return "Tomorrow";
  if (n.daysAway < 21) return `In ${n.daysAway} days`;
  if (n.daysAway < 63) return `In ${Math.round(n.daysAway / 7)} weeks`;
  return `In ${Math.round(n.daysAway / 30.4)} months`;
}
