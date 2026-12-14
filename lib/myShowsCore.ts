// Home tidy-ups (14 Dec 2026, roadmap quick win): pinned and recently viewed shows, and My week.
// No database here, so tests can import it.

export const MAX_STARRED = 8;
export const MAX_RECENT = 6;

/** Ids kept in a person's preferences: whole numbers only, no repeats, newest first. */
export const idList = (v: unknown, max: number): number[] =>
  Array.isArray(v) ? [...new Set(v.map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, max) : [];

/** Put an id at the front of the recently viewed list. Null when it's already first (nothing to save). */
export function pushRecent(list: number[], id: number): number[] | null {
  if (list[0] === id) return null;
  return [id, ...list.filter(x => x !== id)].slice(0, MAX_RECENT);
}

export type WeekEvent = { title: string; production: string | null; productionId: number | null; startDate: string; endDate?: string | null; type: string; href?: string };
export type WeekTask = { id: number; title: string; dueDate: string | null; production?: { name: string } | null };
export type WeekLine = { kind: "date" | "task"; title: string; line: string | null; href: string; late?: boolean };
export type WeekDay = { day: string; label: string; lines: WeekLine[] };

const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Europe/London" }); // 2026-12-14

/**
 * The next seven days (today first): key dates and tour stops for the person's shows (on the team, or pinned),
 * and their tasks due that day. Tasks already late go on today, marked late. Days with nothing are left out.
 */
export function myWeek(events: WeekEvent[], tasks: WeekTask[], myShows: Set<number>, now = new Date()): WeekDay[] {
  const days: WeekDay[] = [];
  const todayKey = dayKey(now);
  for (let i = 0; i < 7; i++) {
    const d = new Date(now.getTime() + i * 86400e3);
    days.push({ day: dayKey(d), label: i === 0 ? "Today" : i === 1 ? "Tomorrow" : d.toLocaleDateString("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "short" }), lines: [] });
  }
  const at = new Map(days.map(d => [d.day, d]));
  const last = days[6].day;
  for (const e of events) {
    if (e.type !== "key_date" && e.type !== "tour_stop") continue;
    if (!e.productionId || !myShows.has(e.productionId)) continue;
    const s = dayKey(new Date(e.startDate)), f = dayKey(new Date(e.endDate ?? e.startDate));
    // A tour stop over several days shows on its first day in the week
    const k = s < todayKey ? (f >= todayKey ? todayKey : null) : s;
    const d = k && k <= last ? at.get(k) : null;
    if (d) d.lines.push({ kind: "date", title: e.title, line: e.production, href: e.href ?? `/productions/${e.productionId}?section=schedule` });
  }
  for (const t of tasks) {
    if (!t.dueDate) continue;
    const k = dayKey(new Date(t.dueDate));
    const late = k < todayKey;
    const d = at.get(late ? todayKey : k);
    if (d) d.lines.push({ kind: "task", title: t.title, line: t.production?.name ?? null, href: `/tasks?highlight=${t.id}`, late });
  }
  // Late tasks first on today, then dates, then the day's tasks
  for (const d of days) d.lines.sort((a, b) => Number(!!b.late) - Number(!!a.late) || (a.kind === b.kind ? 0 : a.kind === "date" ? -1 : 1));
  return days.filter(d => d.lines.length);
}
