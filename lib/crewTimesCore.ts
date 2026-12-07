// Replacing TeamTrack, stage 4b part 1 (7 Dec 2026): worked times. After each day on a booking, the
// person checks their times in the crew app: "Times are right" (the booked times) or "Query" with
// what they actually worked and why. The PM then confirms each day (changing it if need be); once every
// day of a place is confirmed, the place moves to Times confirmed, ready for pay. The PM confirming
// counts as the budget owner's approval (gap check, conflict 4). No database here, so tests use it.
import { cellKey, isTime, shiftHours, type Cell, type Part, type PlanContent } from "./crewPlanCore.ts";

export const TIME_STATUS = { agreed: "Agreed by them", queried: "Queried", confirmed: "Confirmed" } as const;
export type TimeStatus = keyof typeof TIME_STATUS;

/** What was worked on one day: the call and finish, and a second part for a split shift. */
export type Worked = { call: string; end: string; split: Part | null };
export type TimeRow = { date: string; call: string; end: string; splitCall: string | null; splitEnd: string | null; status: string; note: string | null };

export const workedOf = (r: Pick<TimeRow, "call" | "end" | "splitCall" | "splitEnd">): Worked =>
  ({ call: r.call, end: r.end, split: r.splitCall && r.splitEnd ? { call: r.splitCall, end: r.splitEnd } : null });
const asCell = (w: Worked): Cell => ({ count: 1, call: w.call, end: w.end, split: w.split, notes: null, kit: null });
/** Hours worked (both parts of a split; a finish before the call runs past midnight). */
export const workedHours = (w: Worked) => shiftHours(asCell(w)) ?? 0;
/** The booked times for someone's role on a day, if the booking has times. */
export function bookedTimes(content: PlanContent, roleId: string, dayId: string): Worked | null {
  const c = content.cells[cellKey(roleId, dayId)];
  return c?.call && c.end ? { call: c.call, end: c.end, split: c.split?.call && c.split.end ? { call: c.split.call, end: c.split.end } : null } : null;
}

/** Check what someone says they worked: real times, both parts of a split, a day of 20 hours or less. */
export function readWorked(b: Record<string, unknown>): { data: Worked } | { error: string } {
  if (!isTime(b.call) || !isTime(b.end)) return { error: "Put the time you started and finished, like 08:00" };
  const sc = b.splitCall, se = b.splitEnd;
  if ((sc || se) && (!isTime(sc) || !isTime(se))) return { error: "A second part needs a start and a finish" };
  const w: Worked = { call: b.call, end: b.end, split: isTime(sc) && isTime(se) ? { call: sc, end: se } : null };
  if (workedHours(w) > 20) return { error: "That's over 20 hours: check the times" };
  return { data: w };
}

export const sameTimes = (a: Worked | null, b: Worked | null) =>
  !!a && !!b && a.call === b.call && a.end === b.end && (a.split?.call ?? null) === (b.split?.call ?? null) && (a.split?.end ?? null) === (b.split?.end ?? null);

export const timesText = (w: Worked) => `${w.call}–${w.end}${w.split ? `, then ${w.split.call}–${w.split.end}` : ""}`;

/**
 * Someone's days on a place and where each one is: still to come, to check (worked, nothing sent),
 * agreed or queried (waiting for the PM), or confirmed. `allConfirmed` when every worked day is.
 */
export function pickDays(content: PlanContent, roleId: string, dayIds: string[], rows: TimeRow[], today: string) {
  const days = content.days.filter(d => dayIds.includes(d.id) && d.date).sort((a, b) => a.date!.localeCompare(b.date!));
  const out = days.map(d => {
    const row = rows.find(r => r.date === d.date) ?? null;
    const booked = bookedTimes(content, roleId, d.id);
    const state = row ? (row.status as TimeStatus) : d.date! > today ? "coming" as const : "to_check" as const;
    const worked = row ? workedOf(row) : null;
    return { dayId: d.id, date: d.date!, label: d.label, booked, worked, hours: worked ? workedHours(worked) : booked ? workedHours(booked) : null, state, note: row?.note ?? null, changed: !!row && !!booked && !sameTimes(worked, booked) };
  });
  return { days: out, allConfirmed: out.length > 0 && out.every(d => d.state === "confirmed"), toCheck: out.filter(d => d.state === "to_check").length, waiting: out.filter(d => d.state === "agreed" || d.state === "queried").length };
}
