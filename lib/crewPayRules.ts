// How PSG pays a day's work (Toby, 7 Dec 2026). Pure rules, no database.
//   Crew (self-billed) are paid by the hour: every hour from call to finish (and a split's hours)
//   at their hourly rate, topped up to the role's minimum call if it has one. No overtime. Each hour
//   worked between 23:00 and 08:00 gets a fixed overnight uplift on top (one amount for everyone).
//   Freelancers are paid by the day: the day rate covers up to 12 hours, 6 hours or less is a half
//   day, and a day over 12 hours adds another half day.
export const FREELANCE_DAY_HOURS = 12;
export const FREELANCE_HALF_HOURS = 6;
export const OVERNIGHT_FROM = 23 * 60, OVERNIGHT_TO = 8 * 60; // 23:00 to 08:00

/**
 * Safe working (Toby, 7 Dec 2026), kept as settings: the longest day before a warning (14 hours), the
 * rest between shifts (11 hours), and an unpaid break of an hour on any shift over 5 hours. The break
 * comes off hourly crew's paid hours (a split shift's gap is its break, so nothing more comes off).
 */
export type SafeRules = { maxDay: number; minRest: number; breakAfter: number; breakMinutes: number };
export const DEFAULT_SAFE: SafeRules = { maxDay: 14, minRest: 11, breakAfter: 5, breakMinutes: 60 };

/** Read the saved safe-working settings (anything missing or silly falls back to the default). */
export function readSafe(v: unknown): SafeRules {
  let o: Record<string, unknown> = {};
  try { o = typeof v === "string" ? JSON.parse(v) : v && typeof v === "object" ? v as Record<string, unknown> : {}; } catch { o = {}; }
  const n = (k: keyof SafeRules, min: number, max: number) => { const x = Number(o[k]); return o[k] !== "" && o[k] != null && Number.isFinite(x) && x >= min && x <= max ? Math.round(x * 4) / 4 : DEFAULT_SAFE[k]; };
  return { maxDay: n("maxDay", 6, 20), minRest: n("minRest", 6, 16), breakAfter: n("breakAfter", 3, 12), breakMinutes: Math.round(n("breakMinutes", 0, 120)) };
}

/** Check safe-working settings from the form: an error for anything out of range. */
export function cleanSafe(b: Record<string, unknown>): { data: SafeRules } | { error: string } {
  const bad = (k: string, min: number, max: number) => { const x = Number(b[k]); return b[k] === "" || b[k] == null || !Number.isFinite(x) || x < min || x > max; };
  if (bad("maxDay", 6, 20)) return { error: "The longest day is 6 to 20 hours" };
  if (bad("minRest", 6, 16)) return { error: "Rest between shifts is 6 to 16 hours" };
  if (bad("breakAfter", 3, 12)) return { error: "A break is due after 3 to 12 hours" };
  if (bad("breakMinutes", 0, 120)) return { error: "The unpaid break is 0 to 120 minutes" };
  return { data: readSafe(b) };
}

/** The unpaid break that comes off a shift, in hours: over the limit with no split, else none. */
export function breakHours(t: Times, safe: SafeRules = DEFAULT_SAFE): number {
  const h = hoursOf(t);
  if (h == null || t.split || !safe.breakMinutes) return 0;
  return h > safe.breakAfter ? safe.breakMinutes / 60 : 0;
}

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

/**
 * Crew: hours less the unpaid break, × hourly rate (topped up to the minimum call), plus the overnight
 * uplift. Null with no hourly rate.
 */
export function crewPay(t: Times, rate: HourlyRate, upliftPerHour: number, safe: SafeRules = DEFAULT_SAFE) {
  const hours = hoursOf(t);
  if (hours == null || rate.hourRate == null) return null;
  const brk = breakHours(t, safe);
  const worked = r2(hours - brk);
  const paidHours = rate.minHours != null && worked < rate.minHours ? rate.minHours : worked;
  const night = overnightHours(t);
  const uplift = r2(night * (upliftPerHour || 0));
  return { hours, breakHours: brk, paidHours, overnight: night, basic: r2(paidHours * rate.hourRate), uplift, amount: r2(paidHours * rate.hourRate + uplift) };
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

// ── What the client is charged (7 Dec 2026: set on its own terms on the one crew rate card) ─────────
export type ClientCharge = { chargeUnit: string | null; chargeRate: number | null; chargeHalfDayRate: number | null; chargeHours: number | null };

/**
 * A day's charge for one person: by the hour, the hours worked (else the usual hours) × the rate; by
 * the day, a half day at 6 hours or less (blank = half the day charge), else the day. Null when there's
 * no charge, the hours can't be known, or it's charged for the job (counted once per person, not daily).
 */
export function dayCharge(c: ClientCharge, hours: number | null): number | null {
  if (c.chargeRate == null || !c.chargeUnit) return null;
  if (c.chargeUnit === "hour") { const h = hours ?? c.chargeHours; return h == null ? null : r2(c.chargeRate * h); }
  if (c.chargeUnit === "day") return hours != null && hours <= FREELANCE_HALF_HOURS ? r2(c.chargeHalfDayRate ?? c.chargeRate / 2) : c.chargeRate;
  return null;
}

/** A charge as a day rate (the staffing coster prices by the day): by the hour × the usual hours; a job as it is. */
export function chargeAsDayRate(c: ClientCharge): number | null {
  if (c.chargeRate == null || !c.chargeUnit) return null;
  if (c.chargeUnit === "hour") return c.chargeHours ? r2(c.chargeRate * c.chargeHours) : null;
  return c.chargeRate;
}

/** What a position pays a day, as a guide: a freelancer's day rate; crew the hourly rate × the usual hours (at least the minimum call). */
export function payAsDayRate(r: { workerType: string; dayRate: number; hourRate: number | null; minHours: number | null; chargeHours: number | null }): number | null {
  if (r.workerType !== "crew") return r.dayRate;
  return r.hourRate != null && r.chargeHours ? r2(r.hourRate * Math.max(r.chargeHours, r.minHours ?? 0)) : null;
}
