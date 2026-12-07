// Crew app (stage 3c, 7 Dec 2026): Earnings. What someone is booked for in a month at their day rate
// (their own rate for the role, else the card's), when crew get paid for it (1st and 3rd Friday,
// shifts up to the cut-off), and expenses claimed. Self-bill invoices and freelancer invoices against a
// PO arrive in stage 4b; until then the figures are "booked at your day rate", not what's been paid.
// No database here, so the tests use it directly.
import { payDayForShift, nextPayDays, type PayDay, type PayRules } from "./crewCore.ts";

export type EarnShift = {
  pickId: number; job: string; role: string; status: string; dates: string[];
  dayRate: number | null; // null when no rate is set for them in this role
  // What each booked day comes to (crew by the hour, freelancers by the day: 7 Dec 2026); falls back to dayRate
  amounts?: Record<string, number | null>;
};
export type EarnClaim = { date: string | null; sentAt: string; amount: number; status: string };

const round2 = (n: number) => Math.round(n * 100) / 100;
export const monthOf = (iso: string) => iso.slice(0, 7);

/** "2026-12" and the months either side, for the month tabs. */
export function monthTabs(today: string): string[] {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  const at = (d: number) => { const t = new Date(Date.UTC(y, m - 1 + d, 1)); return t.toISOString().slice(0, 7); };
  return [at(-1), at(0), at(1)];
}

export function readMonth(raw: string | null | undefined, today: string): string {
  return raw && /^\d{4}-(0[1-9]|1[0-2])$/.test(raw) ? raw : monthOf(today);
}

/** The month's earnings for one person. Crew get pay days; freelancers invoice us. */
export function earnings(shifts: EarnShift[], claims: EarnClaim[], month: string, today: string, rules: PayRules, type: string) {
  const crew = type === "crew";
  const jobs = shifts.map(s => {
    const days = s.dates.filter(d => monthOf(d) === month).sort();
    const each = (d: string) => (s.amounts ? s.amounts[d] ?? null : s.dayRate);
    const amount = days.length && days.every(d => each(d) != null) ? round2(days.reduce((a, d) => a + each(d)!, 0)) : null;
    const payDays = crew ? [...new Map(days.map(d => payDayForShift(d, rules)).filter((p): p is PayDay => !!p).map(p => [p.payDay, p])).values()] : [];
    return { pickId: s.pickId, job: s.job, role: s.role, status: s.status, days, dayRate: s.dayRate, amount, payDays: payDays.map(p => p.payDay), done: days.length > 0 && days[days.length - 1] < today };
  }).filter(j => j.days.length > 0).sort((a, b) => a.days[0].localeCompare(b.days[0]) || a.job.localeCompare(b.job));

  const booked = round2(jobs.reduce((a, j) => a + (j.amount ?? 0), 0));
  const dayCount = jobs.reduce((a, j) => a + j.days.length, 0);
  const noRate = jobs.filter(j => j.amount == null).length;
  const mine = claims.filter(c => monthOf(c.date ?? c.sentAt) === month && c.status !== "rejected");
  const expenses = round2(mine.reduce((a, c) => a + c.amount, 0));

  // Crew: the next pay day from today, and what's booked in the shifts it covers (any month)
  let next: null | { payDay: string; moved: boolean; shiftsFrom: string; shiftsTo: string; amount: number; days: number } = null;
  if (crew) {
    const p = nextPayDays(today, 1, rules)[0];
    if (p) {
      let amount = 0, days = 0;
      for (const s of shifts) for (const d of s.dates) if (d >= p.shiftsFrom && d <= p.shiftsTo) { days++; amount += (s.amounts ? s.amounts[d] : s.dayRate) ?? 0; }
      next = { payDay: p.payDay, moved: p.moved, shiftsFrom: p.shiftsFrom, shiftsTo: p.shiftsTo, amount: round2(amount), days };
    }
  }
  return { month, crew, booked, dayCount, noRate, expenses, expenseCount: mine.length, next, jobs };
}
