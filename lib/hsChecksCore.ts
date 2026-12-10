// Group H&S stage 5 (10 Dec 2026): inspections and checks, the parts with no database (browser-safe,
// and the tests use them directly). A check repeats every N days, weeks, months or years; the next one
// is due that long after the last was done (or on its first due date). It shows as:
//   failed   the last one failed and its action isn't done yet
//   overdue  past its due date
//   due      due soon: today for a daily check, a day for weekly, a week for monthly, a month for yearly
//   first    never done, not due yet
//   ok       done and not due yet

export const UNITS = ["day", "week", "month", "year"] as const;
export type Unit = (typeof UNITS)[number];
export const isUnit = (u: unknown): u is Unit => typeof u === "string" && (UNITS as readonly string[]).includes(u);
export type CheckStatus = "failed" | "overdue" | "due" | "first" | "ok";
export const STATUS_LABEL: Record<CheckStatus, string> = { failed: "Failed", overdue: "Overdue", due: "Due", first: "First one", ok: "OK" };
const DUE_SOON: Record<Unit, number> = { day: 0, week: 1, month: 7, year: 30 };
const DAY = 86_400_000;

export function intervalLabel(every: number, unit: Unit): string {
  if (every === 1) return { day: "Daily", week: "Weekly", month: "Monthly", year: "Yearly" }[unit];
  if (unit === "month" && [3, 6].includes(every)) return every === 3 ? "Quarterly" : "6-monthly";
  return `Every ${every} ${unit}s`;
}

/** The date `every` units after `d` (months keep the day where they can: 31 Jan + 1 month = 28/29 Feb). */
export function addInterval(d: Date, every: number, unit: Unit): Date {
  const x = new Date(d);
  if (unit === "day") x.setUTCDate(x.getUTCDate() + every);
  else if (unit === "week") x.setUTCDate(x.getUTCDate() + 7 * every);
  else {
    const months = unit === "year" ? 12 * every : every;
    const day = x.getUTCDate();
    x.setUTCDate(1);
    x.setUTCMonth(x.getUTCMonth() + months);
    const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate();
    x.setUTCDate(Math.min(day, last));
  }
  return x;
}

const ukDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(d);
/** Days from today (UK calendar) to a date: 0 today, negative once it's gone. */
export const daysTo = (d: Date | string, now = new Date()) =>
  Math.round((Date.parse(`${ukDay(new Date(d))}T00:00:00Z`) - Date.parse(`${ukDay(now)}T00:00:00Z`)) / DAY);

type Last = { passed: boolean; nextDue: Date | string; actionDoneAt: Date | string | null } | null;
export function checkStatus(check: { firstDue: Date | string; unit: string }, last: Last, now = new Date()): { status: CheckStatus; due: Date } {
  const due = new Date(last ? last.nextDue : check.firstDue);
  if (last && !last.passed && !last.actionDoneAt) return { status: "failed", due };
  const left = daysTo(due, now);
  if (left < 0) return { status: "overdue", due };
  if (left <= DUE_SOON[isUnit(check.unit) ? check.unit : "month"]) return { status: "due", due };
  return { status: last ? "ok" : "first", due };
}

/** The dates a check falls on between two days (for the calendar), starting from its next due date. */
export function occurrences(next: Date, every: number, unit: Unit, from: Date, to: Date, max = 40): Date[] {
  const out: Date[] = [];
  let d = new Date(next);
  for (let i = 0; d <= to && i < 400 && out.length < max; i++) {
    if (d >= from) out.push(d);
    d = addInterval(d, every, unit);
  }
  return out;
}

export const readItems = (s: string): string[] => {
  try { const v = JSON.parse(s); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()) : []; } catch { return []; }
};

/** What the set-up form sent: an error to show, or the fields. */
export function readCheckInput(b: Record<string, unknown>): { error: string } | { name: string; place: string | null; every: number; unit: Unit; doneBy: string | null; items: string[]; firstDue: Date } {
  const text = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
  const name = text(b.name, 120);
  if (!name) return { error: "What's the check called?" };
  const every = Number(b.every);
  if (!Number.isInteger(every) || every < 1 || every > 60) return { error: "How often: a whole number from 1" };
  if (!isUnit(b.unit)) return { error: "How often: days, weeks, months or years" };
  if (typeof b.firstDue !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(b.firstDue)) return { error: "When is it next due?" };
  const items = Array.isArray(b.items) ? b.items.map(x => (typeof x === "string" ? x.trim().slice(0, 200) : "")).filter(Boolean).slice(0, 30) : [];
  return { name, place: text(b.place, 120), every, unit: b.unit, doneBy: text(b.doneBy, 80), items, firstDue: new Date(`${b.firstDue}T12:00:00Z`) };
}

export type Answer = { item: string; ok: boolean; note: string | null };
/** A logged check: each thing on the list passed or failed (a check with no list is passed or failed as a whole). */
export function readAnswers(items: string[], b: Record<string, unknown>): { error: string } | { answers: Answer[]; passed: boolean } {
  if (!items.length) {
    if (typeof b.passed !== "boolean") return { error: "Did it pass?" };
    return { answers: [], passed: b.passed };
  }
  const raw = Array.isArray(b.answers) ? b.answers : [];
  const answers: Answer[] = [];
  for (const item of items) {
    const a = raw.find((x: unknown) => (x as Answer)?.item === item) as Answer | undefined;
    if (!a || typeof a.ok !== "boolean") return { error: `Answer every line: "${item}"` };
    answers.push({ item, ok: a.ok, note: typeof a.note === "string" && a.note.trim() ? a.note.trim().slice(0, 300) : null });
  }
  return { answers, passed: answers.every(a => a.ok) };
}
