// Performance schedule rules (15 Dec 2026, Toby: three-show days with a second matinee, and show times).
// A weekly pattern says which shows run on which weekday (bit 0 = Monday) and at what time; one-off
// dates change a show on or off, or its time. Pure, so the schedule screen, calendar, PDF, PM billing
// and the test all work a day out the same way.

export type ShowKind = "matinee" | "matinee2" | "evening";
export const SHOW_KINDS: ShowKind[] = ["matinee", "matinee2", "evening"]; // the order a day runs in
export const SHOW_LABEL: Record<ShowKind, string> = { matinee: "Matinee", matinee2: "2nd matinee", evening: "Evening" };
export const SHOW_SHORT: Record<ShowKind, string> = { matinee: "M", matinee2: "M2", evening: "E" };

export type Times = Record<ShowKind, string[]>; // 7 weekday times each, "" for none
export type Sched = { weekPattern: number; matineePattern: number; matinee2Pattern?: number | null; showTimes?: string | null };
export type Override = { date: string; type: string; time?: string | null };
export type Show = { kind: ShowKind; time: string | null };

const blankWeek = () => ["", "", "", "", "", "", ""];
const isTime = (t: unknown): t is string => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

export function parseTimes(raw: string | null | undefined): Times {
  let j: Partial<Record<ShowKind, unknown>> = {};
  try { j = JSON.parse(raw ?? "{}") ?? {}; } catch { j = {}; }
  const week = (v: unknown) => { const w = blankWeek(); if (Array.isArray(v)) v.slice(0, 7).forEach((t, i) => { if (isTime(t)) w[i] = t; }); return w; };
  return { matinee: week(j.matinee), matinee2: week(j.matinee2), evening: week(j.evening) };
}

/** Clean times for saving: only real HH:MM values. */
export function cleanTimes(v: unknown): string {
  return JSON.stringify(parseTimes(JSON.stringify(v ?? {})));
}

const pattern = (s: Sched, k: ShowKind) => (k === "evening" ? s.weekPattern : k === "matinee" ? s.matineePattern : s.matinee2Pattern ?? 0) || 0;

/** What an override does: a show on or off, or a show's time. Old types read as before. */
export function readOverride(type: string): { kind: ShowKind; op: "add" | "remove" | "time" } | null {
  if (type === "add" || type === "remove") return { kind: "evening", op: type };
  const m = /^(matinee2|matinee)_(add|remove)$/.exec(type);
  if (m) return { kind: m[1] as ShowKind, op: m[2] as "add" | "remove" };
  const t = /^time_(matinee2|matinee|evening)$/.exec(type);
  if (t) return { kind: t[1] as ShowKind, op: "time" };
  return null;
}
export const overrideType = (kind: ShowKind, op: "add" | "remove" | "time") =>
  op === "time" ? `time_${kind}` : kind === "evening" ? op : `${kind}_${op}`;

/** Monday = 0 … Sunday = 6, for a YYYY-MM-DD date (time zone safe). */
export const dayBit = (date: string) => (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;

export type DayIndex = Map<string, { on: Partial<Record<ShowKind, boolean>>; time: Partial<Record<ShowKind, string>> }>;
export function indexOverrides(overrides: Override[]): DayIndex {
  const ix: DayIndex = new Map();
  for (const o of overrides) {
    const r = readOverride(o.type); if (!r) continue;
    const d = ix.get(o.date) ?? { on: {}, time: {} };
    if (r.op === "time") { if (isTime(o.time)) d.time[r.kind] = o.time; } else d.on[r.kind] = r.op === "add";
    ix.set(o.date, d);
  }
  return ix;
}

/** The weekly pattern's shows for a weekday, before any one-off change. */
export function weeklyShows(s: Sched, bit: number, times: Times = parseTimes(s.showTimes)): Show[] {
  return SHOW_KINDS.filter(k => pattern(s, k) & (1 << bit)).map(k => ({ kind: k, time: times[k][bit] || null }));
}

/** The shows on a date, in running order, with one-off changes applied. */
export function showsOn(date: string, s: Sched, ix: DayIndex, times: Times = parseTimes(s.showTimes)): Show[] {
  const bit = dayBit(date), d = ix.get(date);
  return SHOW_KINDS.filter(k => (d?.on[k] ?? !!(pattern(s, k) & (1 << bit))))
    .map(k => ({ kind: k, time: d?.time[k] ?? (times[k][bit] || null) }));
}

const addDay = (date: string) => new Date(new Date(`${date}T12:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10);

/** Every show day between two dates (inclusive), plus any day added outside them. */
export function performanceDates(s: Sched | null, overrides: Override[], from: string | null, to: string | null): { date: string; shows: Show[] }[] {
  const sch: Sched = s ?? { weekPattern: 0, matineePattern: 0 };
  const ix = indexOverrides(overrides), times = parseTimes(sch.showTimes);
  const out = new Map<string, Show[]>();
  if (from && to && from <= to) for (let d = from; d <= to; d = addDay(d)) { const sh = showsOn(d, sch, ix, times); if (sh.length) out.set(d, sh); }
  for (const [d, v] of ix) if (!out.has(d) && Object.values(v.on).some(Boolean)) { const sh = showsOn(d, sch, ix, times); if (sh.length) out.set(d, sh); }
  return [...out.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, shows]) => ({ date, shows }));
}

/** "Matinee 14:30 · 2nd matinee 17:00 · Evening 19:30", or the short form "M 14:30, M2 17:00, E 19:30". */
export function showsText(shows: Show[], short = false): string {
  return shows.map(x => `${short ? SHOW_SHORT[x.kind] : SHOW_LABEL[x.kind]}${x.time ? ` ${x.time}` : ""}`).join(short ? ", " : " · ");
}

/**
 * The overrides a date needs so it has exactly these shows and times. Anything the same as the weekly
 * pattern needs no override, so an unchanged day keeps following the pattern.
 */
export function overridesFor(date: string, s: Sched, want: Partial<Record<ShowKind, { on: boolean; time?: string | null }>>): { type: string; time: string | null }[] {
  const bit = dayBit(date), times = parseTimes(s.showTimes), out: { type: string; time: string | null }[] = [];
  for (const k of SHOW_KINDS) {
    const w = want[k]; if (!w) continue;
    const base = !!(pattern(s, k) & (1 << bit));
    if (w.on !== base) out.push({ type: overrideType(k, w.on ? "add" : "remove"), time: null });
    const t = isTime(w.time) ? w.time : null;
    if (w.on && t && t !== (times[k][bit] || null)) out.push({ type: overrideType(k, "time"), time: t });
  }
  return out;
}
