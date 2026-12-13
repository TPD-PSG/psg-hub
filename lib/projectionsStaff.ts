// Finance › Projections stage 4 (13 Dec 2026): the staff plan's wages, employer NI and pension, with no
// database. Each person is paid salary ÷ 12 in the months ticked. Employer NI is 15% of pay above £5,000 a
// year (worked a month at a time: £5,000 ÷ 12; directors on the year's running total, as payroll does),
// pension 3.5% of the whole salary; a person's own yearly NI or pension figure replaces the worked-out one,
// spread over their months. Employment Allowance (£10,500) comes off the company's NI from April until it's
// used, when the company claims it. Rates live in one box per company and year, changed each April.
// A line "from the staff plan" (wages, NI or pension) is paid in each month's last week (the week holding
// its last Friday, payday: 14 Dec 2026, Toby), or for NI and pension optionally the month after, in the week holding the 22nd.
// Pay review (13 Dec 2026): reviews are on 1 April, the first month of the year. Salaries typed or imported
// are last year's; the plan pays salary × (1 + review %) all year, or a person's own salary from 1 April.

const DAY = 86400e3;
const p2 = (n: number) => Math.round(n * 100) / 100;
const utc = (s: string) => new Date(`${s}T00:00:00Z`);

export type StaffRates = { niRate: number; niThreshold: number; pensionRate: number; ea: number; reviewPct: number };
export const DEFAULT_RATES: StaffRates = { niRate: 15, niThreshold: 5000, pensionRate: 3.5, ea: 10500, reviewPct: 0 };
export const STAFF_KINDS = ["wages", "ni", "pension"] as const;
export type StaffKind = (typeof STAFF_KINDS)[number];
export type StaffRule = { kind: StaffKind; who: "all" | "part"; later: boolean };
export type StaffRow = {
  id: number; salary: number; director: boolean; months: boolean[]; niOverride: number | null; pensionOverride: number | null;
  /** their salary from 1 April, when it isn't salary + the review % */
  reviewed?: number | null;
  /** the person's employing company or part; null = the projection's own company */
  entityId: number | null;
  /** false when they're employed by another company (not counted in this projection) */
  counted: boolean;
};
type Months = number[];
export type PersonCalc = { id: number; counted: boolean; paid: number; wages: Months; ni: Months; pension: Months; totals: { wages: number; ni: number; pension: number } };
export type StaffCalc = {
  people: PersonCalc[];
  months: { wages: Months; niBefore: Months; ea: Months; ni: Months; pension: Months };
  totals: { wages: number; niBefore: number; ea: number; ni: number; pension: number };
  rates: StaffRates; eaClaim: boolean;
};

const fin = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : d);
/** Read a company-year's stored rates; anything missing takes the default. */
export function ratesOf(raw: string | null | undefined): StaffRates {
  let o: Record<string, unknown> = {};
  try { o = raw ? JSON.parse(raw) ?? {} : {}; } catch { /* defaults */ }
  const review = typeof o.reviewPct === "number" && Number.isFinite(o.reviewPct) && o.reviewPct > -100 ? o.reviewPct : 0;
  return { niRate: fin(o.niRate, DEFAULT_RATES.niRate), niThreshold: fin(o.niThreshold, DEFAULT_RATES.niThreshold), pensionRate: fin(o.pensionRate, DEFAULT_RATES.pensionRate), ea: fin(o.ea, DEFAULT_RATES.ea), reviewPct: review };
}

/** The salary paid this year: their own salary from 1 April, else last year's plus the review. */
export const paidSalary = (r: Pick<StaffRow, "salary" | "reviewed">, rates: Pick<StaffRates, "reviewPct">) =>
  r.reviewed != null ? r.reviewed : Math.round(r.salary * (1 + (rates.reviewPct ?? 0) / 100) * 100) / 100;

const sum = (a: number[]) => p2(a.reduce((x, y) => x + y, 0));
const twelve = () => Array(12).fill(0) as number[];

/** One person's months (April first). */
export function personMonths(r: StaffRow, rates: StaffRates): PersonCalc {
  const paid = Array.from({ length: 12 }, (_, m) => r.months[m] === true);
  const n = paid.filter(Boolean).length;
  const salary = paidSalary(r, rates);
  const wages = paid.map(p => (p ? p2(salary / 12) : 0));
  const spread = (year: number) => paid.map(p => (p && n ? p2(year / n) : 0));
  let ni: number[];
  if (r.niOverride != null) ni = spread(r.niOverride);
  else if (r.director) {
    // directors: NI on the year's running total above the yearly threshold
    let cum = 0;
    ni = wages.map(w => {
      const before = Math.max(0, cum - rates.niThreshold);
      cum += w;
      return p2((Math.max(0, cum - rates.niThreshold) - before) * rates.niRate / 100);
    });
  } else ni = wages.map(w => (w ? p2(Math.max(0, w - rates.niThreshold / 12) * rates.niRate / 100) : 0));
  const pension = r.pensionOverride != null ? spread(r.pensionOverride) : wages.map(w => p2(w * rates.pensionRate / 100));
  return { id: r.id, counted: r.counted, paid: salary, wages, ni, pension, totals: { wages: sum(wages), ni: sum(ni), pension: sum(pension) } };
}

/** Everyone, and the company's months: Employment Allowance comes off its NI from April until used. */
export function staffCalc(rows: StaffRow[], rates: StaffRates, eaClaim: boolean): StaffCalc {
  const people = rows.map(r => personMonths(r, rates));
  const counted = people.filter(p => p.counted);
  const add = (k: "wages" | "ni" | "pension") => twelve().map((_, m) => p2(counted.reduce((t, p) => t + p[k][m], 0)));
  const wages = add("wages"), niBefore = add("ni"), pension = add("pension");
  let left = eaClaim ? rates.ea : 0;
  const ea = niBefore.map(x => { const used = p2(Math.min(x, left)); left = p2(left - used); return used; });
  const ni = niBefore.map((x, m) => p2(x - ea[m]));
  return {
    people, months: { wages, niBefore, ea, ni, pension },
    totals: { wages: sum(wages), niBefore: sum(niBefore), ea: sum(ea), ni: sum(ni), pension: sum(pension) }, rates, eaClaim,
  };
}

/** The financial year's month (0 = April) a week belongs to, by its Friday; -1 outside the year. */
function monthIndex(day: string, yearEnd: string) {
  const thu = new Date(utc(day).getTime() + 4 * DAY); // the Friday
  const end = utc(yearEnd);
  const m = (thu.getUTCFullYear() - end.getUTCFullYear()) * 12 + thu.getUTCMonth() - end.getUTCMonth() + 11;
  return m >= 0 && m < 12 ? m : -1;
}

/** For each month (April first), the week it's paid in: the month's last week, or (later) the week holding
 *  the 22nd of the next month. -1 when that week isn't in the projection. */
export function payWeeks(dates: string[], yearEnd: string, later: boolean): number[] {
  const out = Array(12).fill(-1) as number[];
  if (!later) {
    dates.forEach((d, i) => { const m = monthIndex(d, yearEnd); if (m >= 0) out[m] = i; });
    return out;
  }
  const end = utc(yearEnd);
  for (let m = 0; m < 12; m++) {
    // the 22nd of the month after month m (m = 0 is April of the year before the year end)
    const due = Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 11 + m + 1, 22);
    out[m] = dates.findIndex(d => { const mon = utc(d).getTime(); return mon <= due && due < mon + 7 * DAY; });
  }
  return out;
}

/** A line's weekly amounts from the staff plan. `inLine` picks the people it covers (all counted, or one part).
 *  NI takes its share of the Employment Allowance (in proportion to the NI it covers each month). */
export function staffWeekly(calc: StaffCalc, rule: StaffRule, dates: string[], yearEnd: string, inLine: (p: PersonCalc) => boolean): number[] {
  const who = calc.people.filter(p => p.counted && inLine(p));
  const months = twelve().map((_, m) => {
    if (rule.kind === "wages") return who.reduce((t, p) => t + p.wages[m], 0);
    if (rule.kind === "pension") return who.reduce((t, p) => t + p.pension[m], 0);
    const mine = who.reduce((t, p) => t + p.ni[m], 0);
    const all = calc.months.niBefore[m];
    return all ? mine - calc.months.ea[m] * (mine / all) : 0;
  });
  const weeks = payWeeks(dates, yearEnd, rule.later && rule.kind !== "wages");
  const out = dates.map(() => 0);
  months.forEach((x, m) => { if (weeks[m] >= 0) out[weeks[m]] = p2(out[weeks[m]] + x); });
  return out;
}

/** Guess which of a version's lines are the wages, NI and pension lines (by name), for "Link lines". */
export function guessStaffLines(lines: { id: number; name: string; section: string }[]): Partial<Record<StaffKind, number>> {
  const costs = lines.filter(l => l.section === "overhead" || l.section === "cost_of_sales");
  const find = (re: RegExp, not?: RegExp) => costs.find(l => re.test(l.name) && !(not && not.test(l.name)))?.id;
  const out: Partial<Record<StaffKind, number>> = {};
  const pension = find(/pension/i);
  const ni = find(/\bni\b|\bnic|national insurance|employer'?s? ni/i, /pension/i);
  const wages = find(/salar|wage|payroll|\bpaye\b/i, /pension|\bni\b|\bnic|national insurance|freelanc|crew/i);
  if (wages) out.wages = wages;
  if (ni && ni !== wages) out.ni = ni;
  if (pension && pension !== wages && pension !== ni) out.pension = pension;
  return out;
}
