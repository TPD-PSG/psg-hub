// Finance › Projections stage 2 (13 Dec 2026): working out a version's weekly cash, with no database.
// Lines are typed week by week, or follow a rule: "£X every week / month / quarter / once from … to …" or
// "% of other lines (optionally ex VAT)" (the workbook's crewing cost is income ÷ 1.2 × 94%). Amounts
// include VAT where the line is marked so. When the Hub works out VAT, each quarter's VAT (20/120 of
// VAT-able money in, less the same of money out) is paid one month and seven days after the quarter ends,
// and typed VAT lines (Sage 2202) are left out so it isn't counted twice.
// Stage 4 (13 Dec 2026): a line can also come "from the staff plan" (wages, NI or pension): the caller
// passes a function giving those weekly figures (projectionsStaff.ts works them out).
import type { Section } from "@/lib/projectionsCore";
import { STAFF_KINDS, type StaffKind, type StaffRule } from "./projectionsStaff.ts";

// the same order as projectionsCore's SECTIONS (kept here so this file loads on its own in tests)
const SECTIONS: Section[] = ["income", "other_in", "investment", "tax", "debt", "cost_of_sales", "overhead"];

const DAY = 86400e3;
export const VAT_CODE = "2202";
export const EVERY = ["week", "month", "quarter", "year"] as const;
export type Every = (typeof EVERY)[number];
export type RepeatRule = { amount: number; every: Every; from: number; to: number | null };
export type PercentRule = { of: number[]; pct: number; exVat: boolean };
export type Rule = { rule: "typed"; data: null } | { rule: "repeat"; data: RepeatRule } | { rule: "percent"; data: PercentRule } | { rule: "staff"; data: StaffRule };
/** Weekly figures for a line from the staff plan (given the line, for its part). */
export type StaffWeeks = (line: CashLine, rule: StaffRule) => number[];

export type CashLine = { id: number; section: Section; dir: "in" | "out"; nominalCode: string; vat: boolean; rule: string; ruleData: string | null; amounts: number[]; partEntityId?: number | null };
/** actualWeeks (13 Dec 2026): the first weeks are real money (rolled in). VAT paid in those weeks is what was
 *  really paid (typed on 2202), so the worked-out VAT is only paid from then on. */
/** startWeek (16 Dec 2026): the projection starts in this week (its "starts on" day); weeks before it count nothing
 *  and the cash at the start is the balance going into it. */
export type CashSettings = { firstWeek: string; weeks: number; openingBalance: number; openingVat: number; vatWorked: boolean; vatStagger: number; actualWeeks?: number; startWeek?: number };
export type VatQuarter = { end: string; due: string; owed: number; week: number | null; actual?: boolean };
export type Grid = {
  dates: string[];
  lines: { id: number; amounts: number[]; total: number; replaced: boolean }[];
  sections: { section: Section; amounts: number[]; total: number }[];
  vat: { amounts: number[]; total: number; quarters: VatQuarter[]; later: number } | null;
  moneyIn: number[]; moneyOut: number[]; net: number[]; opening: number[]; closing: number[];
  lowest: { week: number; amount: number }; yearEnd: number;
};

const p2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (s: string) => new Date(`${s}T00:00:00Z`);

export const weekDates = (firstWeek: string, weeks: number) => Array.from({ length: weeks }, (_, i) => iso(new Date(utc(firstWeek).getTime() + i * 7 * DAY)));

/** Read a stored rule; anything broken falls back to typed. */
export function parseRule(rule: string, ruleData: string | null): Rule {
  let d: Record<string, unknown> = {};
  try { d = ruleData ? JSON.parse(ruleData) : {}; } catch { return { rule: "typed", data: null }; }
  if (rule === "repeat" && EVERY.includes(d.every as Every)) {
    return { rule: "repeat", data: { amount: num(d.amount), every: d.every as Every, from: Math.max(0, Math.floor(num(d.from))), to: d.to == null ? null : Math.floor(num(d.to)) } };
  }
  if (rule === "percent" && Array.isArray(d.of)) {
    return { rule: "percent", data: { of: (d.of as unknown[]).map(Number).filter(n => Number.isInteger(n) && n > 0), pct: num(d.pct), exVat: d.exVat !== false } };
  }
  if (rule === "staff" && STAFF_KINDS.includes(d.kind as StaffKind)) {
    return { rule: "staff", data: { kind: d.kind as StaffKind, who: d.who === "part" ? "part" : "all", later: d.later === true } };
  }
  return { rule: "typed", data: null };
}

/** Check a rule sent from the page: returns what to store, or a plain-English problem. */
export function checkRule(raw: { rule?: unknown; data?: unknown }, weeks: number, lineIds: number[], selfId: number | null): { rule: string; ruleData: string | null } | { error: string } {
  const d = (raw.data && typeof raw.data === "object" ? raw.data : {}) as Record<string, unknown>;
  if (raw.rule === "typed") return { rule: "typed", ruleData: null };
  if (raw.rule === "repeat") {
    const amount = Number(d.amount), from = Number(d.from), to = d.to == null || d.to === "" ? null : Number(d.to);
    if (!Number.isFinite(amount) || amount < 0 || amount > 1e9) return { error: "Give an amount of £0 or more" };
    if (!EVERY.includes(d.every as Every)) return { error: "Choose how often: every week, month, quarter or year" };
    if (!Number.isInteger(from) || from < 0 || from >= weeks) return { error: "Choose the week it starts" };
    if (to != null && (!Number.isInteger(to) || to < from || to >= weeks)) return { error: "The last week can't be before the first" };
    return { rule: "repeat", ruleData: JSON.stringify({ amount: p2(amount), every: d.every, from, to }) };
  }
  if (raw.rule === "percent") {
    const of = Array.isArray(d.of) ? [...new Set((d.of as unknown[]).map(Number))] : [];
    const pct = Number(d.pct);
    if (!of.length) return { error: "Choose the line (or lines) it's a percentage of" };
    if (of.some(id => !lineIds.includes(id))) return { error: "One of those lines isn't in this version" };
    if (selfId != null && of.includes(selfId)) return { error: "A line can't be a percentage of itself" };
    if (!Number.isFinite(pct) || pct < 0 || pct > 1000) return { error: "Give a percentage between 0 and 1000" };
    return { rule: "percent", ruleData: JSON.stringify({ of, pct, exVat: d.exVat !== false }) };
  }
  if (raw.rule === "staff") {
    if (!STAFF_KINDS.includes(d.kind as StaffKind)) return { error: "Choose wages, NI or pension from the staff plan" };
    return { rule: "staff", ruleData: JSON.stringify({ kind: d.kind, who: d.who === "part" ? "part" : "all", later: d.kind !== "wages" && d.later === true }) };
  }
  return { error: "Choose how the line is worked out" };
}

/** The weeks a repeat lands in: every week; the first week of each month — the week whose Friday is in
 *  that month (every 3rd for quarterly, counted from the first); or once, in the first week, for yearly. */
export function repeatAmounts(r: RepeatRule, dates: string[]): number[] {
  const out = dates.map(() => 0);
  const last = Math.min(r.to ?? dates.length - 1, dates.length - 1);
  if (r.every === "year") { if (r.from <= last) out[r.from] = r.amount; return out; }
  let monthly = 0;
  for (let i = r.from; i <= last; i++) {
    if (r.every === "week") { out[i] = r.amount; continue; }
    // the first week of a month: its Friday is in a different month from the week before's (the same
    // rule the P&L uses to put a week in a month, so a monthly cost is one a month in both)
    const thu = new Date(utc(dates[i]).getTime() + 4 * DAY); // the Friday
    const before = new Date(thu.getTime() - 7 * DAY);
    if (thu.getUTCMonth() === before.getUTCMonth()) continue;
    if (r.every === "month" || monthly % 3 === 0) out[i] = r.amount;
    monthly++;
  }
  return out;
}

/** Every line's weekly amounts, with rules applied (percentages of percentages work; a loop counts as 0). */
export function lineAmounts(lines: CashLine[], dates: string[], staff?: StaffWeeks): Map<number, number[]> {
  const byId = new Map(lines.map(l => [l.id, l]));
  const done = new Map<number, number[]>();
  const busy = new Set<number>();
  const zero = () => dates.map(() => 0);
  const calc = (id: number): number[] => {
    const hit = done.get(id);
    if (hit) return hit;
    const l = byId.get(id);
    if (!l || busy.has(id)) return zero();
    busy.add(id);
    const r = parseRule(l.rule, l.ruleData);
    let a: number[];
    if (r.rule === "repeat") a = repeatAmounts(r.data, dates);
    else if (r.rule === "staff") a = staff ? staff(l, r.data).map(p2) : zero();
    else if (r.rule === "percent") {
      a = zero();
      for (const src of r.data.of) {
        const base = byId.get(src);
        const v = calc(src);
        const div = r.data.exVat && base?.vat ? 1.2 : 1;
        v.forEach((x, i) => { a[i] += (x / div) * (r.data.pct / 100); });
      }
      a = a.map(p2);
    } else a = dates.map((_, i) => p2(num(l.amounts[i])));
    busy.delete(id);
    done.set(id, a);
    return a;
  };
  for (const l of lines) calc(l.id);
  return done;
}

/** The end of the VAT quarter a day falls in: quarters end in month `stagger` (1–3) and every 3 months after. */
export function quarterEnd(day: string, stagger: number): string {
  const d = utc(day);
  let y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
  while ((m - stagger + 12) % 3 !== 0) { m++; if (m > 12) { m = 1; y++; } }
  return iso(new Date(Date.UTC(y, m, 0)));
}
/** VAT for a quarter (which ends on a month end) is paid one month and seven days after: the end of the next month + 7 days. */
export function vatDue(qEnd: string): string {
  const e = utc(qEnd);
  const endOfNext = new Date(Date.UTC(e.getUTCFullYear(), e.getUTCMonth() + 2, 0));
  return iso(new Date(endOfNext.getTime() + 7 * DAY));
}

/** Quarterly VAT: a week counts in the quarter its Monday is in. Positive = paid out, negative = refunded. */
export function vatPayments(lines: CashLine[], amounts: Map<number, number[]>, s: CashSettings, dates: string[]) {
  const owed = new Map<string, number>();
  const add = (q: string, v: number) => owed.set(q, (owed.get(q) ?? 0) + v);
  for (const l of lines) {
    if (!l.vat || l.section === "tax") continue;
    const a = amounts.get(l.id) ?? [];
    a.forEach((x, i) => { if (x) add(quarterEnd(dates[i], s.vatStagger), (l.dir === "in" ? 1 : -1) * x / 6); });
  }
  const startDay = dates[s.startWeek ?? 0] ?? s.firstWeek; // a later start: VAT owed then is for the quarter before it
  if (s.openingVat) add(quarterEnd(iso(new Date(utc(startDay).getTime() - DAY)), s.vatStagger), s.openingVat);
  const out = dates.map(() => 0);
  const first = utc(dates[0]).getTime();
  let later = 0;
  const quarters: VatQuarter[] = [...owed.keys()].sort().map(end => {
    const due = vatDue(end);
    const w = Math.floor((utc(due).getTime() - first) / (7 * DAY));
    const v = p2(owed.get(end)!);
    const from = Math.min(s.startWeek ?? 0, dates.length - 1);
    const week = w >= from && w < dates.length ? w : w < from ? from : null;
    if (week == null) later += v; else out[week] += v;
    return { end, due, owed: v, week };
  });
  return { amounts: out.map(p2), total: p2(out.reduce((x, y) => x + y, 0)), quarters, later: p2(later) };
}

/** The whole weekly picture for a version. */
export function cashGrid(s: CashSettings, lines: CashLine[], staff?: StaffWeeks): Grid {
  const dates = weekDates(s.firstWeek, s.weeks);
  const amounts = lineAmounts(lines, dates, staff);
  const start = Math.max(0, Math.min(s.startWeek ?? 0, dates.length));
  if (start) for (const [id, a] of amounts) amounts.set(id, a.map((x, i) => (i < start ? 0 : x)));
  const real = Math.max(0, Math.min(s.actualWeeks ?? 0, dates.length));
  const vatLine = (l: CashLine) => s.vatWorked && l.section === "tax" && l.nominalCode === VAT_CODE;
  // with real weeks rolled in, a typed VAT line counts for those weeks only (the real VAT paid)
  const replaced = (l: CashLine) => vatLine(l) && !real;
  if (real) for (const l of lines) if (vatLine(l)) amounts.set(l.id, (amounts.get(l.id) ?? []).map((x, i) => (i < real ? x : 0)));
  const vat = s.vatWorked ? vatPayments(lines, amounts, s, dates) : null;
  if (vat && real) {
    for (const q of vat.quarters) if (q.week != null && q.week < real) q.actual = true;
    vat.amounts = vat.amounts.map((x, i) => (i < real ? 0 : x));
    vat.total = p2(vat.amounts.reduce((x, y) => x + y, 0));
  }
  const zero = () => dates.map(() => 0);
  const sections = SECTIONS.map(section => {
    const a = zero();
    for (const l of lines) if (l.section === section && !replaced(l)) (amounts.get(l.id) ?? []).forEach((x, i) => { a[i] += x; });
    if (section === "tax" && vat) vat.amounts.forEach((x, i) => { a[i] += x; });
    return { section, amounts: a.map(p2), total: p2(a.reduce((x, y) => x + y, 0)) };
  });
  const moneyIn = zero(), moneyOut = zero();
  for (const sec of sections) sec.amounts.forEach((x, i) => {
    if (sec.section === "income" || sec.section === "other_in") moneyIn[i] += x;
    else if (x < 0) moneyIn[i] -= x; // a VAT refund
    else moneyOut[i] += x;
  });
  const net = dates.map((_, i) => p2(moneyIn[i] - moneyOut[i]));
  const opening: number[] = [], closing: number[] = [];
  let bal = p2(s.openingBalance);
  let lowest = { week: 0, amount: Infinity };
  net.forEach((n, i) => { opening.push(bal); bal = p2(bal + n); closing.push(bal); if (i >= start && bal < lowest.amount) lowest = { week: i, amount: bal }; });
  if (lowest.amount === Infinity) lowest = { week: start, amount: p2(s.openingBalance) };
  if (!dates.length) lowest = { week: 0, amount: p2(s.openingBalance) };
  return {
    dates,
    lines: lines.map(l => { const a = amounts.get(l.id) ?? zero(); return { id: l.id, amounts: a, total: p2(a.reduce((x, y) => x + y, 0)), replaced: replaced(l) }; }),
    sections, vat, moneyIn: moneyIn.map(p2), moneyOut: moneyOut.map(p2), net, opening, closing, lowest, yearEnd: bal,
  };
}

/** Several companies' grids for the same year, lined up by week (a company starting later joins from its first week). */
export function groupGrid(companies: { entityId: number; name: string; grid: Grid }[]) {
  const dates = [...new Set(companies.flatMap(c => c.grid.dates))].sort();
  const rows = companies.map(c => {
    const at = new Map(c.grid.dates.map((d, i) => [d, i]));
    let lastClose = c.grid.opening[0] ?? 0;
    const net: number[] = [], closing: number[] = [], moneyIn: number[] = [], moneyOut: number[] = [];
    for (const d of dates) {
      const i = at.get(d);
      if (i == null) { net.push(0); moneyIn.push(0); moneyOut.push(0); closing.push(lastClose); continue; }
      net.push(c.grid.net[i]); moneyIn.push(c.grid.moneyIn[i] ?? 0); moneyOut.push(c.grid.moneyOut[i] ?? 0); lastClose = c.grid.closing[i]; closing.push(lastClose);
    }
    return { entityId: c.entityId, name: c.name, net, closing, moneyIn, moneyOut, opening: c.grid.opening[0] ?? 0, lowest: c.grid.lowest, yearEnd: c.grid.yearEnd };
  });
  const net = dates.map((_, i) => p2(rows.reduce((t, r) => t + r.net[i], 0)));
  const closing = dates.map((_, i) => p2(rows.reduce((t, r) => t + r.closing[i], 0)));
  // 15 Dec 2026: money in and out for the group, each company's real cash added up
  const moneyIn = dates.map((_, i) => p2(rows.reduce((t, r) => t + r.moneyIn[i], 0)));
  const moneyOut = dates.map((_, i) => p2(rows.reduce((t, r) => t + r.moneyOut[i], 0)));
  let lowest = { week: 0, amount: Infinity };
  closing.forEach((c, i) => { if (c < lowest.amount) lowest = { week: i, amount: c }; });
  if (!dates.length) lowest = { week: 0, amount: 0 };
  return { dates, companies: rows, net, closing, moneyIn, moneyOut, lowest, opening: p2(rows.reduce((t, r) => t + r.opening, 0)) };
}
