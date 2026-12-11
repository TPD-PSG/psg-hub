// Production schedules (11 Dec 2026, replacing call sheets): the grid's shapes, cleaning what the
// page sends, and the day's crew totals. No imports, so the browser, the server and the tests all
// share it.

export type ScheduleColumn = { id: string; group: string; label: string };
/** One line of a day. Counts are changes at that time: +2 brings two people on, -1 lets one go. */
export type ScheduleRow = { id: string; time: string | null; action: string; counts: Record<string, number>; note: string };

export const COLUMN_GROUPS = ["Production Staff", "Show Staff", "Venue Staff", "Local Crew (Supplier)"] as const;

// The standard set, as on PSG's own production schedules
const STANDARD: [string, string[]][] = [
  ["Production Staff", ["PM", "Auto", "Carp", "Scenic Artist", "LX", "LX Prog", "Sound", "Video", "Video Prog"]],
  ["Show Staff", ["Company Mgmt", "Stage Mgmt", "LX / Video", "Sound", "Tech Swing", "Wardrobe", "WHAM"]],
  ["Venue Staff", ["Stage", "Flys", "Auto", "LX", "Sound", "Video", "Wardrobe"]],
  ["Local Crew (Supplier)", ["Stage", "Flys", "Auto", "LX", "Sound", "Video", "Wardrobe"]],
];
export function standardColumns(): ScheduleColumn[] {
  return STANDARD.flatMap(([group, labels], g) => labels.map((label, i) => ({ id: `c${g}${i}`, group, label })));
}

export const STANDARD_NOTES = [
  "The times on this schedule are approximate and subject to change.",
  "Tea and dinner breaks will be called by Heads of Department. There will be one tea break in each 5 hour call.",
  "Early lunch and dinner breaks may be called depending on progress. This decision will be made by show and venue HODs.",
  "Please make sure not all HODs are working on the fit-up at the same time, so they can get the 7th day off with no further expense to the production.",
  "Cast calls will be sent out by Company Management and distributed separately.",
  "All venue crew costs must be agreed in advance with the Production Manager, and any additionals must be authorised in writing.",
].join("\n");

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
let seq = 0;
export const newId = (p = "r") => `${p}${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** Reads "09:00", "9.00", "0900" or "9:5" as "HH:MM"; anything else is null. */
export function cleanTime(v: unknown): string | null {
  const m = String(v ?? "").trim().match(/^(\d{1,2})[:.]?(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  return h < 24 && min < 60 ? `${String(h).padStart(2, "0")}:${m[2]}` : null;
}
export const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

export function cleanColumns(v: unknown): ScheduleColumn[] | null {
  if (!Array.isArray(v) || v.length > 80) return null;
  const seen = new Set<string>();
  const out: ScheduleColumn[] = [];
  for (const c of v) {
    const o = (c ?? {}) as Record<string, unknown>;
    const id = str(o.id, 40) || newId("c"), label = str(o.label, 40);
    if (!label || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, group: str(o.group, 60) || "Other", label }); // 60: room for "Local Crew (supplier name)"
  }
  return out;
}

export function cleanRows(v: unknown): ScheduleRow[] | null {
  if (!Array.isArray(v) || v.length > 400) return null;
  return v.map(r => {
    const o = (r ?? {}) as Record<string, unknown>;
    const counts: Record<string, number> = {};
    if (o.counts && typeof o.counts === "object") {
      for (const [k, n] of Object.entries(o.counts as Record<string, unknown>)) {
        const num = typeof n === "number" ? n : Number(String(n).trim());
        if (Number.isInteger(num) && num !== 0 && Math.abs(num) <= 999 && k.length <= 40) counts[k] = num;
      }
    }
    return { id: str(o.id, 40) || newId(), time: cleanTime(o.time), action: str(o.action, 300), counts, note: str(o.note, 300) };
  });
}

export function readJson<T>(s: string | null | undefined, fallback: T): T {
  try { const v = JSON.parse(s ?? ""); return v ?? fallback; } catch { return fallback; }
}

export type ColumnTotal = { peak: number; hours: number; from: string | null; to: string | null };
export type DayTotals = { byColumn: Record<string, ColumnTotal>; peak: number; hours: number; start: string | null; end: string | null };

/**
 * People on and hours per column. A row with no time happens at the time above it. Numbers are
 * changes, so the running total is who's on; time counts until the next time on the day, and the
 * last time ends the call for anyone still on. Times that go backwards have run past midnight.
 * Breaks are included in the hours.
 */
export function dayTotals(rows: ScheduleRow[], columns: ScheduleColumn[]): DayTotals {
  const steps: { at: number; label: string; counts: Record<string, number> }[] = [];
  let at: number | null = null, label: string | null = null, prev: number | null = null, dayShift = 0;
  for (const r of rows) {
    if (r.time) {
      const m = minutesOf(r.time);
      if (prev != null && m + dayShift < prev) dayShift += 1440;
      at = m + dayShift; prev = at; label = r.time;
    }
    if (at == null || label == null) continue; // numbers before the first time can't be placed
    const last = steps[steps.length - 1];
    if (last && last.at === at) { for (const [k, n] of Object.entries(r.counts)) last.counts[k] = (last.counts[k] ?? 0) + n; }
    else steps.push({ at, label, counts: { ...r.counts } });
  }
  const byColumn: Record<string, ColumnTotal> = {};
  for (const c of columns) {
    let on = 0, peak = 0, mins = 0, from: string | null = null, to: string | null = null;
    steps.forEach((s, i) => {
      on = Math.max(0, on + (s.counts[c.id] ?? 0));
      if (on > 0 && from == null) from = s.label;
      peak = Math.max(peak, on);
      const next = steps[i + 1];
      if (next) { mins += on * (next.at - s.at); if (on > 0) to = next.label; }
    });
    byColumn[c.id] = { peak, hours: Math.round(mins / 6) / 10, from, to };
  }
  const all = Object.values(byColumn);
  return {
    byColumn,
    peak: all.reduce((n, t) => n + t.peak, 0),
    hours: Math.round(all.reduce((n, t) => n + t.hours, 0) * 10) / 10,
    start: steps[0]?.label ?? null, end: steps.length > 1 ? steps[steps.length - 1].label : null,
  };
}

/** Columns with a number on the day: the ones a printed day shows. */
export function usedColumns(rows: ScheduleRow[], columns: ScheduleColumn[]) {
  const used = new Set(rows.flatMap(r => Object.keys(r.counts)));
  return columns.filter(c => used.has(c.id));
}

/** A change as typed: "2" brings two on, "-1" lets one go. */
export const showCount = (n: number | undefined) => (n == null ? "" : String(n));
