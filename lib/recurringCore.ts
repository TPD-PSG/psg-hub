// Repeating invoices (13 Dec 2026): the date rules, free of the database so tests can check them.
export const EVERY = { week: "Every week", month: "Every month", quarter: "Every 3 months", year: "Every year" } as const;
export type Every = keyof typeof EVERY;
export const isEvery = (v: unknown): v is Every => typeof v === "string" && v in EVERY;

/** The next date after `d`. Monthly ones made on the 31st fall on the last day of shorter months. */
export function nextAfter(d: Date, every: Every, anchorDay = d.getUTCDate()): Date {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  if (every === "week") { x.setUTCDate(x.getUTCDate() + 7); return x; }
  const months = every === "month" ? 1 : every === "quarter" ? 3 : 12;
  const y = x.getUTCFullYear(), m = x.getUTCMonth() + months;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(anchorDay, last)));
}

/** London's today as midnight UTC of that day (the run compares dates, not times). */
export const dayOf = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/** The days drafts will be made from `next` up to `to` (and not after `end`), for the cash flow forecast. */
export function upcomingDates(next: Date, every: Every, to: Date, end: Date | null = null, max = 120, dayOfMonth: number | null = null): Date[] {
  const out: Date[] = [];
  const anchor = dayOfMonth ?? next.getUTCDate();
  let d = dayOf(next);
  while (d <= to && (!end || d <= end) && out.length < max) { out.push(d); d = nextAfter(d, every, anchor); }
  return out;
}
