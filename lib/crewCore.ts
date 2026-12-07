// Replacing TeamTrack, stage 0 (7 Dec 2026): the rules everything else leans on. No server imports, so the
// pages and the tests use the same code. Decisions: docs/TEAMTRACK_GAP_CHECK.md (Toby's answers at the end).
import { BANK_HOLIDAYS } from "./leave.ts";

// ---------- Who someone is ----------
// Staff are Hub logins (paid through payroll). The crew directory holds freelancers (invoice PSG against a PO,
// hotels booked) and crew (self-billed by the Hub, no hotel unless agreed).
export const WORKER_TYPES = { staff: "Staff", freelancer: "Freelancer", crew: "Crew" } as const;
export type WorkerType = keyof typeof WORKER_TYPES;
/** The types a crew directory entry can have (staff are logins, not directory entries). */
export const DIRECTORY_TYPES = ["freelancer", "crew"] as const;
export type DirectoryType = (typeof DIRECTORY_TYPES)[number];
export const isDirectoryType = (v: unknown): v is DirectoryType => DIRECTORY_TYPES.includes(v as DirectoryType);

/** Which company someone works for. TWS and PSG each see only their own rates, bookings and invoices. */
export const WORKS_FOR = { psg: "PSG", tws: "TWS", both: "PSG and TWS" } as const;
export type WorksFor = keyof typeof WORKS_FOR;
export const isWorksFor = (v: unknown): v is WorksFor => typeof v === "string" && v in WORKS_FOR;

/**
 * The type fields to save from a crew directory form. workerType wins; an older screen's isFreelance tick
 * still works. Nothing sent = nothing changes (or the default for a new person). A bad value is an error.
 */
export function typeFields(body: Record<string, unknown>, isNew: boolean): { workerType?: DirectoryType; isFreelance?: boolean; worksFor?: WorksFor } | { error: string } {
  const out: { workerType?: DirectoryType; isFreelance?: boolean; worksFor?: WorksFor } = {};
  if (body.workerType !== undefined && body.workerType !== null && body.workerType !== "") {
    if (!isDirectoryType(body.workerType)) return { error: "Pick freelancer or crew" };
    out.workerType = body.workerType;
  } else if (typeof body.isFreelance === "boolean") out.workerType = body.isFreelance ? "freelancer" : "crew";
  else if (isNew) out.workerType = "freelancer";
  if (out.workerType) out.isFreelance = out.workerType === "freelancer";
  if (body.worksFor !== undefined && body.worksFor !== null && body.worksFor !== "") {
    if (!isWorksFor(body.worksFor)) return { error: "Pick PSG, TWS or both" };
    out.worksFor = body.worksFor;
  } else if (isNew) out.worksFor = "psg";
  return out;
}

// ---------- Crew pay days ----------
// Crew are paid on the 1st and 3rd Friday of each month. If that Friday is a bank holiday (England and Wales),
// pay moves to the working day before (or after, as a setting). A pay day's run takes every shift worked up to
// the cut-off: by default the Sunday before pay day (Toby, 7 Dec), as long as its times are confirmed when the
// run is made. Later shifts, or ones not yet confirmed, go in the next run.

export type PayRules = {
  /** Day of the week the run's shifts stop at, before pay day: 0 = Sunday … 6 = Saturday. */
  cutoffDay: number;
  /** A pay day on a bank holiday moves to the working day before or after. */
  bankHoliday: "before" | "after";
};
export const DEFAULT_PAY_RULES: PayRules = { cutoffDay: 0, bankHoliday: "before" };
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** The years the bank holiday list covers: pay days outside it can't be trusted. */
export const PAY_DAY_YEARS = [...new Set([...BANK_HOLIDAYS].map(d => Number(d.slice(0, 4))))].sort();

export function readPayRules(raw: { cutoffDay?: unknown; bankHoliday?: unknown } | null | undefined): PayRules {
  const d = Number(raw?.cutoffDay);
  return {
    cutoffDay: Number.isInteger(d) && d >= 0 && d <= 6 ? d : DEFAULT_PAY_RULES.cutoffDay,
    bankHoliday: raw?.bankHoliday === "after" ? "after" : "before",
  };
}

const DAY = 86_400_000;
const ms = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const weekday = (d: string) => new Date(ms(d)).getUTCDay();
const working = (d: string) => { const w = weekday(d); return w !== 0 && w !== 6 && !BANK_HOLIDAYS.has(d); };

/** The 1st and 3rd Friday of a month (month 1–12), before any bank-holiday move. */
export function payFridays(year: number, month: number): [string, string] {
  const first = ms(`${year}-${String(month).padStart(2, "0")}-01`);
  const offset = (5 - new Date(first).getUTCDay() + 7) % 7;
  return [iso(first + offset * DAY), iso(first + (offset + 14) * DAY)];
}

/** The day pay actually goes out for a scheduled Friday, after a bank-holiday move. */
export function actualPayDay(friday: string, rules: PayRules = DEFAULT_PAY_RULES): string {
  let t = ms(friday);
  const step = rules.bankHoliday === "after" ? DAY : -DAY;
  while (!working(iso(t))) t += step;
  return iso(t);
}

/** The last day of shifts a pay day's run takes: the latest cut-off weekday before the scheduled Friday. */
export function cutoffFor(friday: string, rules: PayRules = DEFAULT_PAY_RULES): string {
  let t = ms(friday) - DAY;
  while (new Date(t).getUTCDay() !== rules.cutoffDay) t -= DAY;
  return iso(t);
}

export type PayDay = { friday: string; payDay: string; moved: boolean; shiftsFrom: string; shiftsTo: string };

/** Pay days whose scheduled Friday falls between from and to (inclusive), with the shifts each one takes. */
export function payDaysBetween(from: string, to: string, rules: PayRules = DEFAULT_PAY_RULES): PayDay[] {
  const out: PayDay[] = [];
  const y0 = Number(from.slice(0, 4)), m0 = Number(from.slice(5, 7));
  // start a month early so the first pay day in range knows where its shifts begin
  let y = m0 === 1 ? y0 - 1 : y0, m = m0 === 1 ? 12 : m0 - 1;
  let prevCutoff: string | null = null;
  while (`${y}-${String(m).padStart(2, "0")}` <= to.slice(0, 7)) {
    for (const friday of payFridays(y, m)) {
      const cut = cutoffFor(friday, rules);
      if (friday >= from.slice(0, 10) && friday <= to.slice(0, 10)) {
        const payDay = actualPayDay(friday, rules);
        out.push({ friday, payDay, moved: payDay !== friday, shiftsFrom: prevCutoff ? iso(ms(prevCutoff) + DAY) : iso(ms(cut) - 13 * DAY), shiftsTo: cut });
      }
      prevCutoff = cut;
    }
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}

/** The next pay days on or after a date (by when pay goes out). */
export function nextPayDays(fromIso: string, count = 3, rules: PayRules = DEFAULT_PAY_RULES): PayDay[] {
  const end = iso(ms(fromIso) + 120 * DAY);
  return payDaysBetween(iso(ms(fromIso) - 7 * DAY), end, rules).filter(p => p.payDay >= fromIso.slice(0, 10)).slice(0, count);
}

/** The pay day a shift on this date is paid in, if its times are confirmed by the time that run is made. */
export function payDayForShift(shiftIso: string, rules: PayRules = DEFAULT_PAY_RULES): PayDay | null {
  return payDaysBetween(shiftIso, iso(ms(shiftIso) + 45 * DAY), rules).find(p => p.shiftsTo >= shiftIso.slice(0, 10)) ?? null;
}
