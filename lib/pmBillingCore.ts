// PM fee and retainer billing rules (12 Dec 2026, Toby), with no database so the tests can use them.
// Fee stages are payable on a production milestone (its key date), plus or minus days; a show with no date
// for it yet uses the date Finance typed. Retainers are a weekly amount for each playing week (Monday to
// Sunday with at least one performance), billed monthly; Finance can charge a week with none or skip one.

export const MILESTONES: { key: string; label: string }[] = [
  { key: "pre_production", label: "Start of pre-production" },
  { key: "first_rehearsal", label: "First rehearsal" },
  { key: "load_in", label: "Get-in / load-in" },
  { key: "fit_up", label: "First day of fit-up" },
  { key: "technical_rehearsal", label: "Technical rehearsal" },
  { key: "dress_rehearsal", label: "Dress rehearsal" },
  { key: "preview", label: "First preview" },
  { key: "press_night", label: "Opening / press night" },
  { key: "performance", label: "First performance" },
  { key: "get_out", label: "Get-out" },
];
export const milestoneLabel = (k: string | null | undefined) => MILESTONES.find(m => m.key === k)?.label ?? null;

const DAY = 86400000;
export const ymd = (d: Date) => d.toISOString().slice(0, 10);
const atNoon = (s: string) => new Date(`${s.slice(0, 10)}T12:00:00Z`);

type KD = { type: string; startDate: Date | string };
/** The production's date for a milestone: the earliest key date of that type. */
export function milestoneDate(keyDates: KD[], milestone: string | null | undefined): string | null {
  if (!milestone) return null;
  const ds = keyDates.filter(k => k.type === milestone).map(k => ymd(new Date(k.startDate))).sort();
  return ds[0] ?? null;
}

/** When a stage is due: its milestone's date plus its days, else the date typed in. */
export function stageDue(s: { milestone?: string | null; offsetDays?: number | null; dueDate?: Date | string | null }, keyDates: KD[]): string | null {
  const m = milestoneDate(keyDates, s.milestone);
  if (m) return ymd(new Date(atNoon(m).getTime() + (s.offsetDays ?? 0) * DAY));
  return s.dueDate ? ymd(new Date(s.dueDate)) : null;
}

/** The Monday of a date's week. */
export function mondayOf(d: string): string {
  const t = atNoon(d);
  const back = (t.getUTCDay() + 6) % 7;
  return ymd(new Date(t.getTime() - back * DAY));
}

/** Performance days from a weekly pattern (bit 0 = Monday) between two dates, with added and removed days. */
export function performanceDays(weekPattern: number, matineePattern: number, overrides: { date: string; type: string }[], from: string, to: string): string[] {
  const out: string[] = [];
  const ov = new Map<string, string>();
  for (const o of overrides) ov.set(`${o.date}:${o.type.startsWith("matinee") ? "m" : "e"}`, o.type);
  for (let t = atNoon(from).getTime(); t <= atNoon(to).getTime(); t += DAY) {
    const d = ymd(new Date(t)), bit = (new Date(t).getUTCDay() + 6) % 7;
    const e = ov.get(`${d}:e`), m = ov.get(`${d}:m`);
    const eve = e === "add" ? true : e === "remove" ? false : !!(weekPattern & (1 << bit));
    const mat = m === "matinee_add" ? true : m === "matinee_remove" ? false : !!(matineePattern & (1 << bit));
    if (eve || mat) out.push(d);
  }
  for (const o of overrides) if ((o.type === "add" || o.type === "matinee_add") && !out.includes(o.date)) out.push(o.date);
  return [...new Set(out)].sort();
}

export type RunInfo = {
  isTour: boolean;
  startDate: Date | string | null;
  endDate: Date | string | null;
  keyDates: (KD & { endDate?: Date | string | null })[];
  schedule: { weekPattern: number; matineePattern: number } | null;
  overrides: { date: string; type: string }[];
  tourStops: { performanceStart: Date | string | null; performanceEnd: Date | string | null }[];
};

/** The production's performance days: each tour date's run, or the weekly pattern from opening to closing. */
export function playingDays(p: RunInfo): string[] {
  const d = (v: Date | string | null | undefined) => (v ? ymd(new Date(v)) : null);
  if (p.isTour) {
    const days: string[] = [];
    for (const s of p.tourStops) {
      const a = d(s.performanceStart), b = d(s.performanceEnd) ?? a;
      if (!a || !b) continue;
      for (let t = atNoon(a).getTime(); t <= atNoon(b).getTime(); t += DAY) days.push(ymd(new Date(t)));
    }
    return [...new Set(days)].sort();
  }
  const sch = p.schedule ?? { weekPattern: 0, matineePattern: 0 };
  const open = ["preview", "press_night", "performance"].map(k => milestoneDate(p.keyDates, k)).filter((x): x is string => !!x).sort()[0] ?? d(p.startDate);
  const getOut = milestoneDate(p.keyDates, "get_out");
  const perfEnds = p.keyDates.filter(k => k.type === "performance").map(k => d(k.endDate ?? k.startDate)).filter((x): x is string => !!x).sort();
  const close = getOut ?? perfEnds[perfEnds.length - 1] ?? d(p.endDate);
  if (!sch.weekPattern && !sch.matineePattern) return performanceDays(0, 0, p.overrides, "2000-01-01", "1999-12-31"); // added days only
  if (!open || !close) return performanceDays(0, 0, p.overrides, "2000-01-01", "1999-12-31");
  return performanceDays(sch.weekPattern, sch.matineePattern, p.overrides, open, close);
}

export type Week = { start: string; performances: number; charge: boolean; chosen: boolean };
/** Every week from the first to the last performance week: charged when it has a performance, unless
 *  Finance chose otherwise (a week with none is shown so it can be charged). */
export function retainerWeeks(days: string[], choices: { weekStart: string; charge: boolean }[]): Week[] {
  if (!days.length && !choices.some(c => c.charge)) return [];
  const count = new Map<string, number>();
  for (const x of days) { const w = mondayOf(x); count.set(w, (count.get(w) ?? 0) + 1); }
  const starts = [...count.keys(), ...choices.filter(c => c.charge).map(c => c.weekStart)].sort();
  const out: Week[] = [];
  for (let t = atNoon(starts[0]).getTime(); t <= atNoon(starts[starts.length - 1]).getTime(); t += 7 * DAY) {
    const start = ymd(new Date(t)), performances = count.get(start) ?? 0;
    const c = choices.find(x => x.weekStart === start);
    out.push({ start, performances, charge: c ? c.charge : performances > 0, chosen: !!c });
  }
  return out;
}

/** A week belongs to the month its Monday is in. Months up to and including this one are ready to bill. */
export function retainerMonths(weeks: Week[], billed: string[], today: string): { month: string; weeks: Week[] }[] {
  const by = new Map<string, Week[]>();
  for (const w of weeks) { const m = w.start.slice(0, 7); by.set(m, [...(by.get(m) ?? []), w]); }
  return [...by.entries()].filter(([m, ws]) => m <= today.slice(0, 7) && !billed.includes(m) && ws.some(w => w.charge)).map(([month, ws]) => ({ month, weeks: ws }));
}

/** A one-off payment or the default deposit/fit-up/opening split, as stages tied to milestones. */
export function stagePreset(kind: "one" | "three", total: number): { label: string; amount: number; milestone: string | null }[] {
  if (kind === "one") return [{ label: "Production management fee", amount: Math.round(total * 100) / 100, milestone: null }];
  const a = [Math.round(total * 0.3), Math.round(total * 0.4)];
  return [
    { label: "Deposit", amount: a[0], milestone: null },
    { label: "Fit-up", amount: a[1], milestone: "fit_up" },
    { label: "Opening", amount: Math.round((total - a[0] - a[1]) * 100) / 100, milestone: "press_night" },
  ];
}

export const monthName = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
export const weekName = (w: string) => new Date(`${w}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// Retainer invoice lines like Finance's own (INV2944, 15 Dec 2026): "W/C 29th Sept - Nottingham Theatre Royal"
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "June", "July", "Aug", "Sept", "Oct", "Nov", "Dec"];
export function wcName(w: string): string {
  const d = Number(w.slice(8, 10)), m = Number(w.slice(5, 7)) - 1;
  const th = d % 100 >= 11 && d % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][d % 10] ?? "th";
  return `${d}${th} ${MON[m]}`;
}
/** Where the show plays in a week: the tour date with a performance in it (or the week it's in), else its own venue. */
export function weekVenue(weekStart: string, stops: { performanceStart: Date | string | null; performanceEnd: Date | string | null; venue?: string | null }[], own: string | null): string | null {
  const end = ymd(new Date(atNoon(weekStart).getTime() + 6 * DAY));
  for (const st of stops) {
    const a = st.performanceStart ? ymd(new Date(st.performanceStart)) : null, b = st.performanceEnd ? ymd(new Date(st.performanceEnd)) : a;
    if (a && b && a <= end && b >= weekStart && st.venue) return st.venue;
  }
  return own;
}
export const retainerLine = (weekStart: string, venue: string | null, performances: number) =>
  `Production Management Retainer\nW/C ${wcName(weekStart)}${venue ? ` - ${venue}` : ""}${performances ? "" : " (no performances)"}`;
/** "December 2026", or "September to November 2025" for several months. */
export function monthsName(months: string[]): string {
  const ms = [...months].sort();
  if (ms.length <= 1) return ms[0] ? monthName(ms[0]) : "";
  const a = monthName(ms[0]), b = monthName(ms[ms.length - 1]);
  return a.slice(-4) === b.slice(-4) ? `${a.slice(0, -5)} to ${b}` : `${a} to ${b}`;
}

// ── Reading the PM contract (12 Dec 2026) ──
// What the AI gives back, and how it becomes the fee editor's stages for Finance to check.
export type ContractStage = { label: string; amount: number | null; percent: number | null; milestone: string | null; offsetDays: number | null; date: string | null; trigger: string | null };
export type ContractAnswer = { pmFee: number | null; currency: string | null; stages: ContractStage[]; retainerWeekly: number | null; notes: string | null };
export type Proposal = { pmFee: number | null; retainerWeekly: number | null; stages: { label: string; amount: number; milestone: string | null; offsetDays: number; dueDate: string | null; trigger: string | null }[]; warnings: string[] };

const money = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null);

/** The contract's fee and stages as editor rows: percentages become amounts, a milestone the Hub doesn't know
 *  is dropped (the stage keeps its typed date), and anything to check is listed in warnings. */
export function proposalFrom(a: ContractAnswer): Proposal {
  const warnings: string[] = [];
  if (a.currency && a.currency.toUpperCase() !== "GBP") warnings.push(`The contract is in ${a.currency.toUpperCase()}: the Hub's PM fees are in pounds, so check the amounts`);
  const fee = money(a.pmFee);
  const stages: Proposal["stages"] = [];
  for (const s of a.stages ?? []) {
    let amount = money(s.amount);
    if (amount == null && typeof s.percent === "number" && fee != null) amount = Math.round(fee * s.percent) / 100;
    if (amount == null) { warnings.push(`"${s.label}": no amount found, so it's left out`); continue; }
    const known = s.milestone && MILESTONES.some(m => m.key === s.milestone) ? s.milestone : null;
    const date = s.date && /^\d{4}-\d{2}-\d{2}$/.test(s.date) ? s.date : null;
    const offset = Math.max(-365, Math.min(365, Math.round(s.offsetDays ?? 0)));
    if (!known && !date) warnings.push(`"${s.label}": choose when it's payable${s.trigger ? ` (the contract says: ${s.trigger})` : ""}`);
    stages.push({ label: (s.label || "Stage").slice(0, 60), amount, milestone: known, offsetDays: known ? offset : 0, dueDate: date, trigger: s.trigger });
  }
  const total = stages.reduce((t, s) => t + s.amount, 0);
  if (fee != null && stages.length && Math.abs(total - fee) > 0.5) warnings.push(`The stages add up to £${total.toFixed(2)}, not the fee of £${fee.toFixed(2)}`);
  if (fee != null && !stages.length) {
    stages.push({ label: "Production management fee", amount: fee, milestone: null, offsetDays: 0, dueDate: null, trigger: null });
    warnings.push("The contract gives one fee with no stages: choose when it's payable");
  }
  return { pmFee: fee ?? (stages.length ? Math.round(total * 100) / 100 : null), retainerWeekly: money(a.retainerWeekly) || null, stages, warnings };
}
