// Replacing TeamTrack, stage 1d (7 Dec 2026): staff working hours against the Working Time Regulations
// (48 hours a week averaged over 17 weeks, unless they've signed an opt-out). Hours come from clock-on
// and clock-off times; a day with no clock times but a half-day time entry counts 4 hours a half day
// (and is marked as estimated). No database here, so the tests use it directly.

export const WTD_WEEKLY = 48;
export const WTD_WEEKS = 17;
export const HOURS_PER_HALF_DAY = 4;
/** An opt-out ends this many months after they give notice. */
export const OPT_OUT_NOTICE_MONTHS = 3;

const DAY = 86_400_000;
const ukDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(d); // YYYY-MM-DD

/** The Monday (YYYY-MM-DD) of the week a day is in. */
export function mondayOf(iso: string): string {
  const t = Date.parse(`${iso}T00:00:00Z`);
  const dow = (new Date(t).getUTCDay() + 6) % 7;
  return new Date(t - dow * DAY).toISOString().slice(0, 10);
}

export type Clock = { startAt: Date; endAt: Date | null };
export type DayEntry = { date: Date; days: number };
export type Week = { monday: string; hours: number; estimated: boolean };

/**
 * Hours in each of the `count` weeks up to and including the week of `today`, oldest first.
 * A clock entry counts on the UK day it started; an open one (still clocked on) isn't counted.
 */
export function weeklyHours(clocks: Clock[], entries: DayEntry[], today: Date, count = WTD_WEEKS): Week[] {
  const thisMonday = mondayOf(ukDay(today));
  const mondays = Array.from({ length: count }, (_, i) => new Date(Date.parse(`${thisMonday}T00:00:00Z`) - (count - 1 - i) * 7 * DAY).toISOString().slice(0, 10));
  const byDay = new Map<string, number>();
  for (const c of clocks) {
    if (!c.endAt) continue;
    const h = Math.max(0, (c.endAt.getTime() - c.startAt.getTime()) / 3600e3);
    const d = ukDay(c.startAt);
    byDay.set(d, (byDay.get(d) ?? 0) + h);
  }
  const estimated = new Map<string, number>();
  for (const e of entries) {
    const d = e.date.toISOString().slice(0, 10);
    if (byDay.has(d)) continue; // clocked that day: the clock times are the record
    estimated.set(d, (estimated.get(d) ?? 0) + e.days * 2 * HOURS_PER_HALF_DAY);
  }
  return mondays.map(monday => {
    let hours = 0, est = false;
    for (let i = 0; i < 7; i++) {
      const d = new Date(Date.parse(`${monday}T00:00:00Z`) + i * DAY).toISOString().slice(0, 10);
      hours += byDay.get(d) ?? 0;
      if (estimated.has(d)) { hours += estimated.get(d)!; est = true; }
    }
    return { monday, hours: Math.round(hours * 10) / 10, estimated: est };
  });
}

/** The average over the weeks given (the law's reference period, 17 weeks). */
export const averageHours = (weeks: Week[]) => (weeks.length ? Math.round((weeks.reduce((s, w) => s + w.hours, 0) / weeks.length) * 10) / 10 : 0);

export type OptOut = { signedAt: Date; noticeAt: Date | null; endsAt: Date | null };
export type OptOutState = "none" | "opted-out" | "notice" | "ended";

/** Where someone's opt-out stands today. */
export function optOutState(o: OptOut | null | undefined, today = new Date()): OptOutState {
  if (!o) return "none";
  if (o.endsAt && o.endsAt <= today) return "ended";
  return o.noticeAt ? "notice" : "opted-out";
}

/** When an opt-out ends after notice: three months on (the same day of the month, or the month's last day). */
export function optOutEnds(noticeAt: Date): Date {
  const d = new Date(Date.UTC(noticeAt.getUTCFullYear(), noticeAt.getUTCMonth() + OPT_OUT_NOTICE_MONTHS, 1));
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(noticeAt.getUTCDate(), last));
  return d;
}

/** Over the limit? Only matters without a current opt-out. */
export function wtdFlag(avg: number, state: OptOutState): "over" | "near" | null {
  if (state === "opted-out" || state === "notice") return null;
  if (avg > WTD_WEEKLY) return "over";
  return avg > WTD_WEEKLY - 4 ? "near" : null;
}
