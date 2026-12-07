// How PSG pays a day's work (Toby, 7 Dec 2026). Pure rules, no database.
//   Crew (self-billed) are paid by the hour: every hour from call to finish (and a split's hours)
//   at their hourly rate, topped up to the role's minimum call if it has one. No overtime. Each hour
//   worked between 23:00 and 08:00 gets a fixed overnight uplift on top (one amount for everyone).
//   Freelancers are paid by the day: the day rate covers up to 12 hours, 6 hours or less is a half
//   day, and a day over 12 hours adds another half day.
export const FREELANCE_DAY_HOURS = 12;
export const FREELANCE_HALF_HOURS = 6;
export const OVERNIGHT_FROM = 23 * 60, OVERNIGHT_TO = 8 * 60; // 23:00 to 08:00

export type Times = { call: string | null; end: string | null; split?: { call: string | null; end: string | null } | null };
export type HourlyRate = { hourRate: number | null; minHours: number | null };
export type DayRate = { dayRate: number; halfDayRate: number };

const r2 = (n: number) => Math.round(n * 100) / 100;
const mins = (t: string | null) => (t && /^\d{2}:\d{2}$/.test(t) ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : null);

/** A part of a shift as minutes from the start of its day (the end past 1440 when it runs past midnight). */
function span(call: string | null, end: string | null): [number, number] | null {
  const a = mins(call), b = mins(end);
  if (a == null || b == null) return null;
  return [a, b > a ? b : b + 1440];
}
const parts = (t: Times) => [span(t.call, t.end), t.split ? span(t.split.call, t.split.end) : null].filter((x): x is [number, number] => !!x);

/** Hours worked: call to finish, plus a split. Null when the times aren't set. */
export function hoursOf(t: Times): number | null {
  const p = parts(t);
  if (!p.length) return null;
  return r2(p.reduce((s, [a, b]) => s + (b - a), 0) / 60);
}

/** Hours of the shift that fall between 23:00 and 08:00. */
export function overnightHours(t: Times): number {
  // The overnight windows a shift starting on day 0 can touch (a shift is under 24 hours a part)
  const windows: [number, number][] = [[0, OVERNIGHT_TO], [OVERNIGHT_FROM, 1440 + OVERNIGHT_TO], [1440 + OVERNIGHT_FROM, 2880 + OVERNIGHT_TO]];
  let m = 0;
  for (const [a, b] of parts(t)) for (const [x, y] of windows) m += Math.max(0, Math.min(b, y) - Math.max(a, x));
  return r2(m / 60);
}

/** Crew: hours × hourly rate (topped up to the minimum call), plus the overnight uplift. Null with no hourly rate. */
export function crewPay(t: Times, rate: HourlyRate, upliftPerHour: number) {
  const hours = hoursOf(t);
  if (hours == null || rate.hourRate == null) return null;
  const paidHours = rate.minHours != null && hours < rate.minHours ? rate.minHours : hours;
  const night = overnightHours(t);
  const uplift = r2(night * (upliftPerHour || 0));
  return { hours, paidHours, overnight: night, basic: r2(paidHours * rate.hourRate), uplift, amount: r2(paidHours * rate.hourRate + uplift) };
}

/** Freelancers: a half day at 6 hours or less, a day up to 12, a day and a half over 12. */
export function freelancePay(hours: number | null, rate: DayRate) {
  const h = hours ?? FREELANCE_DAY_HOURS; // no times booked: a full day
  const kind = h <= FREELANCE_HALF_HOURS ? "half" : h <= FREELANCE_DAY_HOURS ? "day" : "day_and_half";
  const amount = kind === "half" ? rate.halfDayRate : kind === "day" ? rate.dayRate : rate.dayRate + rate.halfDayRate;
  return { hours: h, kind, amount: r2(amount) } as const;
}

export const FREELANCE_KIND = { half: "half day", day: "day", day_and_half: "day and a half (over 12 hours)" } as const;

/** Read the overnight uplift setting (£ an hour, 0 to 100). */
export function readUplift(v: unknown): number | null {
  const n = Number(String(v ?? "").replace(/[£\s]/g, ""));
  return Number.isFinite(n) && n >= 0 && n <= 100 ? r2(n) : null;
}
