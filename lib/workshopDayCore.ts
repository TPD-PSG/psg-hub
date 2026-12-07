// Replacing TeamTrack, TWS stage part b (7 Dec 2026): the workshop day and workshop weeks. The brief:
// TWS works through Christmas and closes only on bank holidays (England and Wales); bank holidays are
// greyed out, never offered as work days and left out of day counts. A standard workshop day is
// 08:00–16:30 with a 30-minute lunch, as settings. No database here, so the tests use it directly.
import { BANK_HOLIDAYS } from "./leave.ts";

export type WorkshopDay = { start: string; end: string; lunchMinutes: number; location: string };
export const DEFAULT_WORKSHOP_DAY: WorkshopDay = { start: "08:00", end: "16:30", lunchMinutes: 30, location: "" };

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const at = (d: string) => Date.parse(`${d}T00:00:00Z`);

/** The settings as stored (JSON), or the defaults. */
export function readWorkshopDay(raw: string | null | undefined): WorkshopDay {
  try {
    const o = raw ? JSON.parse(raw) : null;
    const c = cleanWorkshopDay(o ?? {});
    return "data" in c ? c.data : DEFAULT_WORKSHOP_DAY;
  } catch { return DEFAULT_WORKSHOP_DAY; }
}

/** The settings as sent from the page. */
export function cleanWorkshopDay(b: Record<string, unknown>): { data: WorkshopDay } | { error: string } {
  const start = typeof b.start === "string" && b.start ? b.start : DEFAULT_WORKSHOP_DAY.start;
  const end = typeof b.end === "string" && b.end ? b.end : DEFAULT_WORKSHOP_DAY.end;
  if (!TIME.test(start) || !TIME.test(end)) return { error: "Times are HH:MM, e.g. 08:00" };
  if (mins(end) <= mins(start)) return { error: "The day ends after it starts" };
  const lunch = b.lunchMinutes === undefined || b.lunchMinutes === "" ? DEFAULT_WORKSHOP_DAY.lunchMinutes : Number(b.lunchMinutes);
  if (!Number.isInteger(lunch) || lunch < 0 || lunch > 120) return { error: "Lunch is 0 to 120 minutes" };
  if (lunch >= mins(end) - mins(start)) return { error: "Lunch is longer than the day" };
  const location = typeof b.location === "string" ? b.location.trim().replace(/\s+/g, " ").slice(0, 200) : "";
  return { data: { start, end, lunchMinutes: lunch, location } };
}

/** Paid hours in a workshop day: 08:00–16:30 less 30 minutes = 8. */
export const workshopHours = (d: WorkshopDay) => Math.round(((mins(d.end) - mins(d.start) - d.lunchMinutes) / 60) * 100) / 100;

export const isBankHoliday = (d: string) => BANK_HOLIDAYS.has(d);
const weekday = (d: string) => { const n = new Date(at(d)).getUTCDay(); return n >= 1 && n <= 5; };

/** Workshop days from start to end: Monday to Friday, never a bank holiday. */
export function workshopDays(start: string, end: string): string[] {
  const out: string[] = [];
  if (!start || !end || end < start) return out;
  for (let t = at(start); t <= at(end) && out.length < 400; t += DAY) { const d = iso(t); if (weekday(d) && !isBankHoliday(d)) out.push(d); }
  return out;
}

/** The Monday of the week a day falls in. */
export const mondayOf = (d: string) => { const t = at(d); const dow = (new Date(t).getUTCDay() + 6) % 7; return iso(t - dow * DAY); };

/** Weeks from a Monday: each with its days and any bank holidays in it (for the heading). */
export function workshopWeeks(fromMonday: string, weeks: number) {
  return Array.from({ length: weeks }, (_, i) => {
    const mon = iso(at(fromMonday) + i * 7 * DAY);
    const days = Array.from({ length: 7 }, (_, j) => iso(at(mon) + j * DAY));
    return { monday: mon, friday: days[4], sunday: days[6], bankHolidays: days.filter(isBankHoliday), workDays: days.filter(d => weekday(d) && !isBankHoliday(d)).length };
  });
}

/** Does a date range touch a week? */
export const inWeek = (from: string, to: string, w: { monday: string; sunday: string }) => from <= w.sunday && to >= w.monday;
