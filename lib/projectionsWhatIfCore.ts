// Finance › Projections (13 Dec 2026, Toby: "do all of them"): quick "what if" sliders, nothing saved. From
// this week on: sales (the Income section) up or down by a percentage, cost of sales and running costs
// likewise, customers paying some weeks later, and suppliers paid some weeks later (not wages from the staff
// plan). Money pushed past the year end isn't in the year. Lines worked out as a percentage of other lines
// follow them (then take their own section's change). Pure: tests import it directly.

export type Knobs = { sales: number; costs: number; overheads: number; inLate: number; outLate: number };
export type WhatLine = { id: number; section: string; rule: string; amounts: number[] };
export const NO_CHANGE: Knobs = { sales: 0, costs: 0, overheads: 0, inLate: 0, outLate: 0 };

const p2 = (n: number) => Math.round(n * 100) / 100;
const clamp = (n: unknown, lo: number, hi: number) => { const x = Number(n); return Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : 0; };

/** Knobs from a query or body: percentages −100 to +200, weeks 0 to 26. */
export function readKnobs(raw: Record<string, unknown>): Knobs {
  return { sales: clamp(raw.sales, -100, 200), costs: clamp(raw.costs, -100, 200), overheads: clamp(raw.overheads, -100, 200), inLate: Math.round(clamp(raw.inLate, 0, 26)), outLate: Math.round(clamp(raw.outLate, 0, 26)) };
}

/** The percentage change for a section's lines. */
export function pctFor(section: string, k: Knobs) {
  return section === "income" ? k.sales : section === "cost_of_sales" ? k.costs : section === "overhead" ? k.overheads : 0;
}

/** How late a line's money moves (customers for Income, suppliers for cost of sales and running costs, not wages). */
export function lateFor(l: WhatLine, k: Knobs) {
  if (l.section === "income") return k.inLate;
  if ((l.section === "cost_of_sales" || l.section === "overhead") && l.rule !== "staff") return k.outLate;
  return 0;
}

/** One line's weeks with the change from week `from` on; returns the new weeks and what went past the year end. */
export function changeLine(l: WhatLine, from: number, k: Knobs, opts: { shift?: boolean } = {}) {
  const f = 1 + pctFor(l.section, k) / 100;
  const late = opts.shift === false ? 0 : lateFor(l, k);
  const out = l.amounts.map((x, i) => (i < from ? x : 0));
  let past = 0;
  l.amounts.forEach((x, i) => {
    if (i < from || !x) return;
    const to = i + late, v = x * f;
    if (to < out.length) out[to] += v; else past += v;
  });
  return { amounts: out.map(p2), past: p2(past) };
}

export const anyChange = (k: Knobs) => Object.values(k).some(x => x !== 0);
