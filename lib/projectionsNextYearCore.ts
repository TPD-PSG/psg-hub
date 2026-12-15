// Finance › Projections (15 Dec 2026, Toby: "build the start next year button"): the rules for starting next
// year from this year's main version, with no database. Next year's weeks carry straight on from this year's
// last week (by the year each week's Friday is in) to the new year end. A line's weeks move on 52 weeks (the same week of the year, same weekday);
// a "repeat" line's from / to weeks move the same way. Salaries become what they're paid this year, so next
// year's pay review starts from there.
const DAY = 86400e3;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const utc = (s: string) => new Date(`${s}T00:00:00Z`).getTime();

/** A year end one year on (29 Feb becomes 28 Feb). */
export function nextYearEnd(ye: string): string {
  const d = new Date(utc(ye));
  const y = d.getUTCFullYear() + 1, m = d.getUTCMonth();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return iso(Date.UTC(y, m, Math.min(d.getUTCDate(), last)));
}

/** Next year's first week and how many weeks reach the new year end. A week belongs to the year its Friday is
 *  in (as the P&L and balance sheet count it), so a last week whose Friday is after the year end is next year's
 *  first, and next year runs to the last week whose Friday is on or before the new year end. */
export function nextWeeks(firstWeek: string, weeks: number, yearEnd: string, newYearEnd: string) {
  const f0 = utc(firstWeek), fri = (i: number) => f0 + (i * 7 + 4) * DAY;
  let lastIn = -1;
  for (let i = 0; i < weeks; i++) if (fri(i) <= utc(yearEnd)) lastIn = i;
  if (lastIn < 0) lastIn = weeks - 1;
  const first = f0 + (lastIn + 1) * 7 * DAY;
  const count = Math.max(1, Math.floor((utc(newYearEnd) - (first + 4 * DAY)) / (7 * DAY)) + 1);
  // how far the weeks line up: week i next year is the same week of the year (52 weeks on) as this year's week i + shift
  return { firstWeek: iso(first), weeks: count, shift: lastIn + 1 - 52 };
}

/** A line's weeks moved on a year: week i takes this year's week i + shift; weeks with nothing to take are 0. */
export function moveAmounts(a: number[], shift: number, weeks: number): number[] {
  return Array.from({ length: weeks }, (_, i) => { const x = a[i + shift]; return typeof x === "number" && Number.isFinite(x) ? x : 0; });
}

/** A repeat rule's weeks moved on a year; null when it had already stopped before next year starts. */
export function moveRepeat<T extends { from: number; to: number | null }>(d: T, shift: number, weeks: number): T | null {
  const to = d.to == null ? null : d.to - shift;
  if (to != null && to < 0) return null;
  const from = Math.max(0, d.from - shift);
  if (from >= weeks) return null;
  return { ...d, from, to: to == null ? null : Math.min(to, weeks - 1) };
}
