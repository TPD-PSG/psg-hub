// Tour Stops tab ordering (roadmap #16, Tom, 22 Nov): once the tour has left a venue,
// that stop drops to the bottom of the list. Exports keep plain date order.

type StopDates = {
  stopNumber: number;
  loadInDate?: string | Date | null;
  startDate?: string | Date | null;
  endDate?: string | Date | null;
  performanceStart?: string | Date | null;
  performanceEnd?: string | Date | null;
};

// Calendar date in UK time, e.g. "2026-11-22", so "left" flips at midnight here, not in UTC
const ukDay = (d: string | Date) => new Date(d).toLocaleDateString("en-CA", { timeZone: "Europe/London" });

/** True once the stop's last day (get-out, else last show, else first day) is before today. */
export function hasLeftVenue(stop: StopDates, now: Date = new Date()): boolean {
  const last = stop.endDate ?? stop.performanceEnd ?? stop.startDate ?? stop.loadInDate;
  if (!last || Number.isNaN(new Date(last).getTime())) return false; // no dates yet: treat as upcoming
  return ukDay(last) < ukDay(now);
}

const hasDates = (s: StopDates) => !!(s.endDate ?? s.performanceEnd ?? s.startDate ?? s.loadInDate);

/**
 * Upcoming and current stops first, then finished ones; each group in stop-number order.
 * A stop with no dates entered counts as finished when a later stop on the tour has finished
 * (e.g. an opening venue nobody went back and dated).
 */
export function orderForTourList<T extends StopDates>(stops: T[], now: Date = new Date()): T[] {
  const byNumber = (a: T, b: T) => a.stopNumber - b.stopNumber;
  const lastFinished = Math.max(-Infinity, ...stops.filter(s => hasLeftVenue(s, now)).map(s => s.stopNumber));
  const finished = (s: T) => hasLeftVenue(s, now) || (!hasDates(s) && s.stopNumber < lastFinished);
  return [...stops.filter(s => !finished(s)).sort(byNumber), ...stops.filter(finished).sort(byNumber)];
}

/** Same rule as the list, for styling one stop (needs the whole tour for undated stops). */
export function isFinishedStop<T extends StopDates>(stop: T, stops: T[], now: Date = new Date()): boolean {
  if (hasLeftVenue(stop, now)) return true;
  if (hasDates(stop)) return false;
  return stops.some(s => s.stopNumber > stop.stopNumber && hasLeftVenue(s, now));
}

// Stop numbers follow the dates (roadmap, Tom, 7 Dec 2026): a stop added late, or added in the wrong
// order, takes its place by its first day. A stop with no dates yet keeps the place it was put in.

/** A stop's first day there: get-in, else opening, else first show. null = not dated yet. */
export function firstDayOf(s: StopDates): number | null {
  const d = s.loadInDate ?? s.startDate ?? s.performanceStart;
  const t = d ? new Date(d).getTime() : NaN;
  return Number.isNaN(t) ? null : t;
}

/** The tour in its proper order: dated stops by first day, undated stops left in their slots. */
export function properOrder<T extends StopDates & { id: number }>(stops: T[]): T[] {
  const now = [...stops].sort((a, b) => a.stopNumber - b.stopNumber || a.id - b.id);
  const dated = now.filter(s => firstDayOf(s) != null).sort((a, b) => firstDayOf(a)! - firstDayOf(b)! || a.stopNumber - b.stopNumber || a.id - b.id);
  let i = 0;
  return now.map(s => (firstDayOf(s) != null ? dated[i++] : s));
}

/** True when the numbers aren't 1, 2, 3… in proper order (stops added out of order, gaps, repeats). */
export function needsRenumber<T extends StopDates & { id: number }>(stops: T[]): boolean {
  return properOrder(stops).some((s, i) => s.stopNumber !== i + 1);
}

/**
 * The new numbers, as [id, number] pairs for the stops that change. `move` puts one stop at a
 * number first (for stops with no dates yet); dated stops then still keep to their dates.
 */
export function renumbered<T extends StopDates & { id: number }>(stops: T[], move?: { id: number; to: number }): [number, number][] {
  let order = properOrder(stops);
  const mover = move ? order.find(s => s.id === move.id) : undefined;
  if (mover && Number.isFinite(move!.to)) {
    order = order.filter(s => s !== mover);
    order.splice(Math.min(Math.max(Math.round(move!.to) - 1, 0), order.length), 0, mover);
    order = properOrder(order.map((s, i) => ({ ...s, stopNumber: i + 1 })));
  }
  const was = new Map(stops.map(s => [s.id, s.stopNumber]));
  return order.map((s, i) => [s.id, i + 1] as [number, number]).filter(([id, n]) => was.get(id) !== n);
}
