// Crew lines on a hire's quote (5 Dec 2026). A crew line is a charge that says what crew the quote
// prices: a role, how many people and how many days, charged (and paid) a day each. Its quantity is
// people × days. When the hire is confirmed, each crew line becomes a crew job to fill: one job for
// its people, over its days from the hire's (or its section's) first day. Shared by the server, the
// pages and the tests; no server imports.
import type { RunDay } from "./crewRun.ts";

const r2 = (n: number) => Math.round(n * 100) / 100;
const daysWord = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

const hoursWord = (n: number) => `${n} ${n === 1 ? "hour" : "hours"}`;

/**
 * "Crew: 2 × Lighting technician, 3 days", and "…, 3 days of 12 hours" with start and finish times
 * (8 Dec 2026). A line without times keeps its old text, so quote versions don't see a change.
 */
export const crewLineText = (role: string, people: number, days: number, hours?: number | null, units?: number | null, activity?: string | null) =>
  `Crew: ${people} × ${role}, ${daysWord(days)}${hours ? ` of ${hoursWord(hours)}` : ""}${units != null && units !== 1 ? ` (${unitsWord(units)} each)` : ""}${activity ? ` · ${activity}` : ""}`;

/** People × days × the days charged for each (1 unless set: 0.5 a half day, 1.5 a long day). */
export const crewQuantity = (people: number, days: number, units?: number | null) => r2(people * days * (units ?? 1));

/** What the crew can be doing on a day of a crew job (8 Dec 2026); anything else can be typed. */
export const CREW_ACTIVITIES = ["Travel", "Load in", "Rehearsal", "Previews", "Performance", "Load out"] as const;

/** A half day is up to this many hours; each further this-many hours adds another half day. */
export const HALF_DAY_HOURS = 5;
/**
 * The days charged for a day of these hours (8 Dec 2026, Toby: "work it out based on the hours, then
 * we edit it"): up to 5 hours ½, up to 10 hours 1, up to 15 hours 1½, and so on. No times: 1.
 */
export function dayUnitsFor(hours: number | null | undefined): number {
  if (!hours || hours <= 0) return 1;
  return Math.max(0.5, Math.ceil(hours / HALF_DAY_HOURS - 1e-9) / 2);
}
/** "half a day", "1 day", "1.5 days" */
export const unitsWord = (n: number) => (n === 0.5 ? "half a day" : `${n} ${n === 1 ? "day" : "days"}`);

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
/** "8:00" or "08:00" as "08:00"; anything else null. */
export function readTime(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim().replace(/^(\d):/, "0$1:");
  return TIME.test(t) ? t : null;
}

/** Hours from start to finish ("08:00" to "20:00" is 12); a finish at or before the start runs past midnight. */
export function hoursBetween(start: string | null | undefined, end: string | null | undefined): number | null {
  const a = readTime(start), b = readTime(end);
  if (!a || !b) return null;
  const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  let d = mins(b) - mins(a);
  if (d <= 0) d += 24 * 60;
  return r2(d / 60);
}

export type CrewLineIn = { role: string; people: number; days: number; start: string | null; end: string | null; hours: number | null; date: string | null; unit: "hour" | null; units: number | null; activity: string | null };

/** Check a crew line's role, people, days and times (from a form or the API). */
export function crewLineFields(c: { crewRole?: unknown; crewPeople?: unknown; crewDays?: unknown; crewStart?: unknown; crewEnd?: unknown; crewDate?: unknown; crewUnit?: unknown; crewDayUnits?: unknown; crewActivity?: unknown }): CrewLineIn | { error: string } {
  const role = typeof c.crewRole === "string" ? c.crewRole.trim().replace(/\s+/g, " ").slice(0, 80) : "";
  if (!role) return { error: "Say what the crew role is, e.g. Lighting technician" };
  const people = Number(c.crewPeople ?? 1);
  if (!Number.isInteger(people) || people < 1 || people > 200) return { error: `${role}: say how many people, from 1 to 200` };
  const days = Number(c.crewDays ?? 1);
  if (!isFinite(days) || days <= 0 || days > 60 || Math.round(days * 2) !== days * 2) return { error: `${role}: days are whole or half days, up to 60` };
  const given = (v: unknown) => v != null && String(v).trim() !== "";
  let start: string | null = null, end: string | null = null;
  if (given(c.crewStart) || given(c.crewEnd)) {
    start = readTime(c.crewStart); end = readTime(c.crewEnd);
    if (!start || !end) return { error: `${role}: give both a start and a finish time (like 08:00), or neither` };
  }
  const hours = hoursBetween(start, end);
  // Its own first day (8 Dec 2026), else its section's or the hire's
  let date: string | null = null;
  if (given(c.crewDate)) {
    const d = String(c.crewDate).trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(Date.parse(`${d}T00:00:00Z`))) return { error: `${role}: the day isn't a date` };
    date = d;
  }
  // Priced by the hour: every hour from start to finish, so it needs its times
  const unit = c.crewUnit === "hour" ? "hour" : null;
  if (unit && !hours) return { error: `${role}: give a start and finish time to charge by the hour` };
  // Days charged for each day (by the day only): half days, from ½ to 3; 1 is kept as blank
  let units: number | null = null;
  if (!unit && given(c.crewDayUnits)) {
    const u = Number(c.crewDayUnits);
    if (!isFinite(u) || u < 0.5 || u > 3 || Math.round(u * 2) !== u * 2) return { error: `${role}: days charged are 0.5, 1, 1.5, up to 3` };
    units = u === 1 ? null : u;
  }
  const activity = typeof c.crewActivity === "string" && c.crewActivity.trim() ? c.crewActivity.trim().replace(/\s+/g, " ").slice(0, 40) : null;
  return { role, people, days, start, end, hours, date, unit, units, activity };
}

/**
 * A crew rate as a day's charge and pay: an hourly rate × the line's hours (from its times, every
 * hour charged, no break taken off) or else the rate's usual hours; a day or job rate as it is.
 */
export function crewLineFromRate(rate: { role: string; unit: string; hours: number | null; payRate: number | null; chargeRate: number | null }, lineHours?: number | null) {
  const h = lineHours || rate.hours;
  const per = (n: number | null) => (n == null ? null : rate.unit === "hour" ? (h ? r2(n * h) : null) : n);
  return { role: rate.role, unitPrice: per(rate.chargeRate), unitCost: per(rate.payRate) };
}

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * The days a crew line works, from its first day: one after another, the last a half day when it
 * ends in a half. One day gives null (a crew job on one date, no run).
 */
export function crewLineRun(firstDay: string, days: number): RunDay[] | null {
  if (days <= 1) return null;
  const run: RunDay[] = [];
  for (let i = 0, left = days; left > 0; i++, left -= 1) run.push({ label: `Day ${i + 1}`, date: addDays(firstDay, i), days: left >= 1 ? 1 : 0.5 });
  return run;
}

/** What one person is paid for a day of a crew job (by the hour: the rate × the hours). */
export const dayPay = (j: { payRate: number | null; payUnit: string; hours: number | null }) =>
  j.payRate == null ? null : r2(j.payUnit === "hour" ? j.payRate * (j.hours ?? 0) : j.payRate);
