// Repeating tasks (14 Dec 2026): monthly checks, weekly reports. Pure, shared with the tests and forms.
export const REPEATS = { week: "Every week", fortnight: "Every 2 weeks", month: "Every month", quarter: "Every 3 months", year: "Every year" } as const;
export type Repeat = keyof typeof REPEATS;

export function cleanRepeat(v: unknown): Repeat | null {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(REPEATS, v) ? (v as Repeat) : null;
}

/** The next due date: one step on from the last due date (or from today if it had none). Months keep the
 *  day of the month, or the month's last day when it's shorter (31 Jan → 28 Feb). If that's still in the
 *  past (ticked off very late), it keeps stepping until it's today or later. */
export function nextDue(from: Date | null, repeat: Repeat, today: Date): Date {
  const start = from ?? today;
  const step = (d: Date, n: number): Date => {
    if (repeat === "week" || repeat === "fortnight") return new Date(d.getTime() + n * (repeat === "week" ? 7 : 14) * 86_400_000);
    const months = (repeat === "month" ? 1 : repeat === "quarter" ? 3 : 12) * n;
    const y = start.getUTCFullYear(), m = start.getUTCMonth() + months, day = start.getUTCDate();
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(day, last), start.getUTCHours(), start.getUTCMinutes()));
  };
  const todayStart = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  let n = 1, next = step(start, 1);
  while (next.getTime() < todayStart && n < 600) next = step(start, ++n);
  return next;
}
