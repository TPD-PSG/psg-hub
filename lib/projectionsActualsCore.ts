// Finance › Projections (13 Dec 2026, extras): actual figures against the projection, with no database.
// Past weeks (from the version's first week up to the week before this one) are compared side by side —
// projected, actual, difference — by week, by month and by Sage code; nothing in the projection changes.
// Actual money is the Hub's own records: the Wise feed's lines (coded through the invoice, expense or Sage
// code they're matched to) and payments recorded on invoices that no bank line covers. The cash from this
// week on runs from the real bank balance plus the projection's weeks.
import { weekOf } from "./projectionsHubCore.ts";

const p2 = (n: number) => Math.round(n * 100) / 100;

/** One piece of real money: in or out, gross, on a Sage code (null = a bank line not matched or coded yet). */
export type Movement = { date: string; dir: "in" | "out"; amount: number; code: string | null; source: "wise" | "payment" };
/** A projection line's weeks, with its direction (money in sections are "in"). */
export type ProjLine = { dir: "in" | "out"; code: string; amounts: number[] };

/** The weeks that are over: the version's weeks before the one holding today. */
export function pastWeeks(dates: string[], today: string) {
  const w = weekOf(dates, today);
  return w < 0 ? 0 : Math.min(w, dates.length);
}

/** Split an amount across an invoice's lines by their value (codes missing take the invoice's own). */
export function splitByLines(amount: number, lines: { net: number; code: string | null }[], fallback: string | null): { code: string | null; amount: number }[] {
  const total = lines.reduce((t, l) => t + Math.abs(l.net), 0);
  if (!lines.length || total === 0) return [{ code: fallback, amount: p2(amount) }];
  const out = new Map<string | null, number>();
  let given = 0;
  lines.forEach((l, i) => {
    const part = i === lines.length - 1 ? p2(amount - given) : p2(amount * Math.abs(l.net) / total);
    given = p2(given + part);
    const code = l.code ?? fallback;
    out.set(code, p2((out.get(code) ?? 0) + part));
  });
  return [...out].map(([code, a]) => ({ code, amount: a }));
}

/** Past weeks side by side. weeks: the grid's money in and out (so the totals match the cash page); lines and
 *  vat: the projection by Sage code (VAT worked out goes on 2202, a refund as money in). */
export function actualsCompare(dates: string[], today: string, weeks: { moneyIn: number[]; moneyOut: number[] }, lines: ProjLine[], vat: number[] | null, moves: Movement[]) {
  const n = pastWeeks(dates, today);
  const zero = () => Array(n).fill(0) as number[];
  const projIn = weeks.moneyIn.slice(0, n), projOut = weeks.moneyOut.slice(0, n), actIn = zero(), actOut = zero();
  const rows = new Map<string, { dir: "in" | "out"; code: string | null; projected: number; actual: number }>();
  const row = (dir: "in" | "out", code: string | null) => {
    const k = `${dir}|${code ?? ""}`;
    const r = rows.get(k) ?? { dir, code, projected: 0, actual: 0 };
    rows.set(k, r);
    return r;
  };
  for (const l of lines) {
    let t = 0;
    for (let w = 0; w < n; w++) t += l.amounts[w] ?? 0;
    if (t) row(l.dir, l.code).projected += t;
  }
  if (vat) {
    let paid = 0, back = 0;
    for (let w = 0; w < n; w++) { const x = vat[w] ?? 0; if (x < 0) back -= x; else paid += x; }
    if (paid) row("out", "2202").projected += paid;
    if (back) row("in", "2202").projected += back;
  }
  const unmatched = { in: 0, out: 0, count: 0 };
  let counted = 0;
  for (const m of moves) {
    const w = weekOf(dates, m.date);
    if (w < 0 || w >= n) continue;
    counted++;
    (m.dir === "in" ? actIn : actOut)[w] += m.amount;
    row(m.dir, m.code).actual += m.amount;
    if (m.code == null) { unmatched[m.dir] = p2(unmatched[m.dir] + m.amount); unmatched.count++; }
  }
  const sum = (a: number[]) => p2(a.reduce((x, y) => x + y, 0));
  const out = [...rows.values()].map(r => ({ ...r, projected: p2(r.projected), actual: p2(r.actual), diff: p2(r.actual - r.projected) }))
    .sort((a, b) => (a.dir === b.dir ? Math.abs(b.diff) - Math.abs(a.diff) : a.dir === "in" ? -1 : 1));
  return {
    weeks: n, through: n ? dates[n - 1] : null,
    week: { projIn: projIn.map(p2), projOut: projOut.map(p2), actIn: actIn.map(p2), actOut: actOut.map(p2) },
    totals: { projIn: sum(projIn), projOut: sum(projOut), actIn: sum(actIn), actOut: sum(actOut) },
    rows: out, unmatched, movements: counted,
  };
}

/** Weeks to months for the past weeks (a week's month is its Friday's), oldest first. */
export function pastMonths(dates: string[], w: { projIn: number[]; projOut: number[]; actIn: number[]; actOut: number[] }) {
  const months: { month: string; projIn: number; projOut: number; actIn: number; actOut: number }[] = [];
  w.projIn.forEach((_, i) => {
    const thu = new Date(new Date(`${dates[i]}T00:00:00Z`).getTime() + 4 * 86400e3).toISOString().slice(0, 7); // the Friday
    let m = months.at(-1);
    if (!m || m.month !== thu) { m = { month: thu, projIn: 0, projOut: 0, actIn: 0, actOut: 0 }; months.push(m); }
    m.projIn = p2(m.projIn + w.projIn[i]); m.projOut = p2(m.projOut + w.projOut[i]);
    m.actIn = p2(m.actIn + w.actIn[i]); m.actOut = p2(m.actOut + w.actOut[i]);
  });
  return months;
}

/** The cash from the real bank balance on: the balance at the start of its week, then the projection's weeks. */
export function fromBank(dates: string[], net: number[], balance: { amount: number; asOf: string } | null) {
  if (!balance) return null;
  const w = weekOf(dates, balance.asOf);
  if (w < 0 || w >= dates.length) return null;
  let bal = balance.amount, lowest = { week: w, amount: Infinity };
  const closing = dates.map((_, i) => {
    if (i < w) return null;
    bal = p2(bal + (net[i] ?? 0));
    if (bal < lowest.amount) lowest = { week: i, amount: bal };
    return bal;
  });
  return { week: w, asOf: balance.asOf, amount: balance.amount, closing, lowest, yearEnd: closing.at(-1) as number };
}
