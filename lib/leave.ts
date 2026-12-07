// Holidays and leave (resource planning, Dec 2026): the rules, shared by the server, the pages and the
// tests (no server imports). A day off counts when it's a working day: Monday to Friday and not a bank
// holiday (England and Wales). Half days come off either end. Only holidays count against the
// allowance; time off in lieu, sickness (stage 1d of replacing TeamTrack), unpaid and other leave show on the planner but don't use it up.

export const LEAVE_KIND = { holiday: "Holiday", toil: "Time off in lieu", sickness: "Sickness", unpaid: "Unpaid leave", other: "Other leave" } as const;
export type LeaveKind = keyof typeof LEAVE_KIND;
export const LEAVE_STATUS = { pending: "Waiting", approved: "Approved", declined: "Declined", cancelled: "Cancelled" } as const;
export type LeaveStatus = keyof typeof LEAVE_STATUS;
/** The Hub's starting allowance when an admin hasn't set one (days a year, bank holidays on top). */
export const DEFAULT_ALLOWANCE = 25;

/** England and Wales bank holidays (gov.uk), 2025 to 2029. */
export const BANK_HOLIDAYS = new Set([
  "2025-01-01", "2025-04-18", "2025-04-21", "2025-05-05", "2025-05-26", "2025-08-25", "2025-12-25", "2025-12-26",
  "2026-01-01", "2026-04-03", "2026-04-06", "2026-05-04", "2026-05-25", "2026-08-31", "2026-12-25", "2026-12-28",
  "2027-01-01", "2027-03-26", "2027-03-29", "2027-05-03", "2027-05-31", "2027-08-30", "2027-12-27", "2027-12-28",
  "2028-01-03", "2028-04-14", "2028-04-17", "2028-05-01", "2028-05-29", "2028-08-28", "2028-12-25", "2028-12-26",
  "2029-01-01", "2029-03-30", "2029-04-02", "2029-05-07", "2029-05-28", "2029-08-27", "2029-12-25", "2029-12-26",
]);

const DAY = 86_400_000;
const ms = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
export const isoOf = (t: number | Date) => new Date(t).toISOString().slice(0, 10);
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.slice(0, 10)) && !isNaN(ms(v));
export const isWorkingDay = (iso: string) => { const d = new Date(ms(iso)).getUTCDay(); return d !== 0 && d !== 6 && !BANK_HOLIDAYS.has(iso.slice(0, 10)); };

type Span = { startDate: string; endDate: string; startHalf?: boolean; endHalf?: boolean };

/**
 * The working days a stretch of leave takes. With `clip`, only the days inside it (a half day counts
 * only when its own end is inside).
 */
export function leaveDays(l: Span, clip?: { from: string; to: string }) {
  const s = l.startDate.slice(0, 10), e = l.endDate.slice(0, 10);
  const from = clip && clip.from > s ? clip.from : s, to = clip && clip.to < e ? clip.to : e;
  let n = 0;
  for (let t = ms(from); t <= ms(to); t += DAY) if (isWorkingDay(isoOf(t))) n++;
  if (n === 0) return 0;
  if (s === e) return l.startHalf || l.endHalf ? 0.5 : 1;
  if (l.startHalf && from === s && isWorkingDay(s)) n -= 0.5;
  if (l.endHalf && to === e && isWorkingDay(e)) n -= 0.5;
  return n;
}

/** The leave year a day falls in, the year starting on the 1st of `startMonth` (1 = January). */
export function leaveYear(iso: string, startMonth = 1) {
  const y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7));
  const first = m >= startMonth ? y : y - 1;
  const from = `${first}-${String(startMonth).padStart(2, "0")}-01`;
  const next = startMonth === 1 ? `${first + 1}-01-01` : `${first + 1}-${String(startMonth).padStart(2, "0")}-01`;
  return { from, to: isoOf(ms(next) - DAY), label: startMonth === 1 ? String(first) : `${first}/${String(first + 1).slice(2)}` };
}

export type LeaveIn = { kind: LeaveKind; startDate: string; endDate: string; startHalf: boolean; endHalf: boolean; note: string | null; days: number };

/** Check leave from the form: the dates, the halves, and that it takes at least half a working day. */
export function leaveFields(b: Record<string, unknown>): { data: LeaveIn } | { error: string } {
  const kind = b.kind ?? "holiday";
  if (typeof kind !== "string" || !Object.prototype.hasOwnProperty.call(LEAVE_KIND, kind)) return { error: "It's a holiday, time off in lieu, sickness, unpaid or other leave" };
  if (!isDay(b.startDate)) return { error: "Give the first day off" };
  const startDate = b.startDate.slice(0, 10);
  const endDate = isDay(b.endDate) ? b.endDate.slice(0, 10) : startDate;
  if (endDate < startDate) return { error: "The last day is before the first" };
  if (ms(endDate) - ms(startDate) > 365 * DAY) return { error: "Up to a year at a time" };
  const startHalf = b.startHalf === true || b.startHalf === "true", endHalf = b.endHalf === true || b.endHalf === "true";
  if (startDate === endDate && startHalf && endHalf) return { error: "For half a day, tick one half only" };
  const days = leaveDays({ startDate, endDate, startHalf, endHalf });
  if (days <= 0) return { error: "Those days are all weekends or bank holidays" };
  const note = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 500) : null;
  return { data: { kind: kind as LeaveKind, startDate, endDate, startHalf, endHalf, note, days } };
}

/** A person's holiday for a leave year: allowance, approved, waiting and what's left. */
export function allowanceSummary(allowance: number | null, requests: (Span & { kind: string; status: string })[], year: { from: string; to: string }) {
  const sum = (status: string) => requests.filter(r => r.kind === "holiday" && r.status === status && r.startDate.slice(0, 10) <= year.to && r.endDate.slice(0, 10) >= year.from)
    .reduce((a, r) => a + leaveDays(r, year), 0);
  const approved = sum("approved"), pending = sum("pending");
  return { allowance, approved, pending, left: allowance == null ? null : allowance - approved - pending };
}

/** "Mon 12 Jan", "Mon 12 Jan (pm)" */
export function leaveWhen(l: Span) {
  const d = (iso: string) => new Date(ms(iso)).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const s = l.startDate.slice(0, 10), e = l.endDate.slice(0, 10);
  if (s === e) return `${d(s)}${l.startHalf ? " (afternoon)" : l.endHalf ? " (morning)" : ""}`;
  return `${d(s)}${l.startHalf ? " (from midday)" : ""} to ${d(e)}${l.endHalf ? " (to midday)" : ""}`;
}

export const daysText = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)} day${n === 1 ? "" : "s"}`;
