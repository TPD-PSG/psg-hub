// Finance › Projections (14 Dec 2026, Toby: "all"): rolling 12 months — the cash for the 52 weeks from this
// week, running across the year end into the next year's main version. Pure sums; loading is in
// lib/projectionsRolling.ts.

export type YearSeries = {
  yearEnd: string; label: string; followsOn: boolean;
  dates: string[]; inYear: number[]; moneyIn: number[]; moneyOut: number[]; closing: number[]; opening: number;
};
export type RollWeek = { date: string; yearEnd: string; in: number; out: number; closing: number };
export type Rolling = {
  weeks: RollWeek[];
  /** where a year doesn't follow on: its own cash at the start, against the year before's end */
  jumps: { date: string; yearEnd: string; was: number; now: number }[];
  /** set when the weeks stop short: the last year end there's a projection for */
  stopsAfter: string | null;
  start: number; lowest: { date: string; amount: number } | null; belowZero: { weeks: number; first: string | null };
  months: { month: string; in: number; out: number; closing: number }[];
};

const p2 = (n: number) => Math.round(n * 100) / 100;
const DAY = 86400000;

/** The Monday on or before a day. */
export function mondayOf(day: string): string {
  const t = Date.parse(`${day}T00:00:00Z`);
  const dow = (new Date(t).getUTCDay() + 6) % 7;
  return new Date(t - dow * DAY).toISOString().slice(0, 10);
}

/** "2027-01" from a week's Friday (payday: a month's last week holds its last Friday). */
const monthKey = (monday: string) => new Date(Date.parse(`${monday}T00:00:00Z`) + 4 * DAY).toISOString().slice(0, 7);

export function rolling(years: YearSeries[], from: string, n = 52): Rolling {
  const ys = [...years].sort((a, b) => a.yearEnd.localeCompare(b.yearEnd));
  // each week from its own year (the year whose weeks it counts in); a week no year counts falls back to any
  // year that has it (a last year's 53rd week)
  const owner = new Map<string, { y: number; i: number }>();
  ys.forEach((y, k) => y.inYear.forEach(i => { if (y.dates[i] != null && !owner.has(y.dates[i])) owner.set(y.dates[i], { y: k, i }); }));
  ys.forEach((y, k) => y.dates.forEach((d, i) => { if (!owner.has(d)) owner.set(d, { y: k, i }); }));
  const dates = [...owner.keys()].filter(d => d >= from).sort().slice(0, n);
  // the cash before the first week: the week before's closing in its own year, else the first year's start
  const before = [...owner.keys()].filter(d => d < from).sort().at(-1);
  const start = before ? ys[owner.get(before)!.y].closing[owner.get(before)!.i] : (dates.length ? ys[owner.get(dates[0])!.y].opening : 0);
  const weeks: RollWeek[] = [];
  const jumps: Rolling["jumps"] = [];
  let prevYear = before ? owner.get(before)!.y : -1, prevClose = start;
  for (const d of dates) {
    const { y, i } = owner.get(d)!;
    const yr = ys[y];
    if (prevYear >= 0 && y !== prevYear && !yr.followsOn && Math.abs(yr.opening - prevClose) >= 0.5)
      jumps.push({ date: d, yearEnd: yr.yearEnd, was: p2(prevClose), now: p2(yr.opening) });
    weeks.push({ date: d, yearEnd: yr.yearEnd, in: p2(yr.moneyIn[i] ?? 0), out: p2(yr.moneyOut[i] ?? 0), closing: p2(yr.closing[i] ?? prevClose) });
    prevYear = y; prevClose = yr.closing[i] ?? prevClose;
  }
  let lowest: Rolling["lowest"] = null, below = 0, first: string | null = null;
  for (const w of weeks) {
    if (lowest == null || w.closing < lowest.amount) lowest = { date: w.date, amount: w.closing };
    if (w.closing < 0) { below++; first ??= w.date; }
  }
  const months: Rolling["months"] = [];
  for (const w of weeks) {
    const m = monthKey(w.date);
    const last = months.at(-1);
    if (last?.month === m) { last.in = p2(last.in + w.in); last.out = p2(last.out + w.out); last.closing = w.closing; }
    else months.push({ month: m, in: w.in, out: w.out, closing: w.closing });
  }
  return { weeks, jumps, stopsAfter: weeks.length < n && ys.length ? ys.at(-1)!.yearEnd : null, start: p2(start), lowest, belowZero: { weeks: below, first }, months };
}

/** Several companies' rolling weeks added up by week; a company with no figure for a week keeps its last cash. */
export function addRolling(list: Rolling[]): Rolling {
  const dates = [...new Set(list.flatMap(r => r.weeks.map(w => w.date)))].sort();
  const n = Math.max(0, ...list.map(r => r.weeks.length));
  const use = dates.slice(0, n);
  const series = list.map(r => { const at = new Map(r.weeks.map(w => [w.date, w])); let last = r.start; return use.map(d => { const w = at.get(d); if (w) last = w.closing; return { in: w?.in ?? 0, out: w?.out ?? 0, closing: last }; }); });
  const ys: YearSeries[] = [{
    yearEnd: "", label: "", followsOn: true, dates: use, inYear: use.map((_, i) => i), opening: p2(list.reduce((t, r) => t + r.start, 0)),
    moneyIn: use.map((_, i) => series.reduce((t, s) => t + s[i].in, 0)), moneyOut: use.map((_, i) => series.reduce((t, s) => t + s[i].out, 0)),
    closing: use.map((_, i) => series.reduce((t, s) => t + s[i].closing, 0)),
  }];
  const r = rolling(ys, use[0] ?? "", n);
  const stops = list.map(x => x.stopsAfter).filter((x): x is string => !!x).sort();
  return { ...r, start: ys[0].opening, weeks: r.weeks.map(w => ({ ...w, yearEnd: "" })), jumps: list.flatMap(x => x.jumps), stopsAfter: stops[0] ?? null };
}
