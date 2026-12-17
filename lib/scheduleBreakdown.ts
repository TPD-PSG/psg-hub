// Schedule breakdown (17 Dec 2026, Toby: "a simple breakdown version" of the schedule): a grid of days
// down the side and Morning / Afternoon / Evening / Overnight across, each cell free text, like the
// fit-up and tech breakdowns production managers keep in Excel. A row is a date, or a label with no
// date ("Pre Rig Day 1", "TBC"), or a blank spacer between weeks; "whole day" text spans the three
// day sessions ("DAY OFF"). No Hub imports, so tests can load it.

export const SESSIONS = ["morning", "afternoon", "evening", "overnight"] as const;
export type Session = (typeof SESSIONS)[number];
export const SESSION_LABEL: Record<Session, string> = { morning: "Morning", afternoon: "Afternoon", evening: "Evening", overnight: "Overnight" };

export type BreakdownRow = {
  date?: string | null; // YYYY-MM-DD
  label?: string | null; // instead of (or as well as) a date: "Pre Rig Day 1"
  note?: string | null; // under the date or label: "TBC"
  spacer?: boolean; // a blank line between weeks
  allDay?: string | null; // spans morning to evening: "DAY OFF"
  morning?: string | null; afternoon?: string | null; evening?: string | null; overnight?: string | null;
};

export const MAX_ROWS = 400;
const CELL = 600;
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.replace(/\r\n/g, "\n").trim().slice(0, max) : null);
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(`${v}T00:00:00Z`));

/** Checks rows sent from the page: keeps only known fields, trims text, drops anything else. */
export function readRows(raw: unknown): { rows: BreakdownRow[] } | { error: string } {
  if (!Array.isArray(raw)) return { error: "Rows should be a list" };
  if (raw.length > MAX_ROWS) return { error: `A breakdown can have up to ${MAX_ROWS} rows` };
  const rows: BreakdownRow[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") return { error: "Each row should be an object" };
    const o = r as Record<string, unknown>;
    if (o.spacer === true) { rows.push({ spacer: true }); continue; }
    if (o.date != null && o.date !== "" && !isDay(o.date)) return { error: "Dates are YYYY-MM-DD" };
    const row: BreakdownRow = {};
    if (isDay(o.date)) row.date = o.date;
    const label = text(o.label, 80), note = text(o.note, 80), allDay = text(o.allDay, CELL);
    if (label) row.label = label;
    if (note) row.note = note;
    if (allDay) row.allDay = allDay;
    for (const s of SESSIONS) { const v = text(o[s], CELL); if (v && !(allDay && s !== "overnight")) row[s] = v; }
    rows.push(row);
  }
  return { rows };
}

/** Parses stored rows; anything unreadable comes back empty. */
export function parseRows(json: string | null | undefined): BreakdownRow[] {
  try { const r = readRows(JSON.parse(json ?? "[]")); return "rows" in r ? r.rows : []; } catch { return []; }
}

const addDay = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** A new breakdown's rows: a day each from first to last, with a spacer after each Sunday (up to MAX_ROWS). */
export function daysBetween(from: string, to: string): BreakdownRow[] {
  if (!isDay(from) || !isDay(to) || to < from) return [];
  const rows: BreakdownRow[] = [];
  for (let d = from; d <= to && rows.length < MAX_ROWS; d = addDay(d, 1)) {
    rows.push({ date: d });
    if (new Date(`${d}T00:00:00Z`).getUTCDay() === 0 && d < to) rows.push({ spacer: true });
  }
  return rows;
}

/** The day after the last dated row above `index` (for "add a day below"), or null. */
export function nextDate(rows: BreakdownRow[], index: number): string | null {
  for (let i = index; i >= 0; i--) if (rows[i]?.date) return addDay(rows[i].date!, 1);
  return null;
}

/** "Monday, 29 June 2026" */
export function longDay(d: string) {
  return new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

/** What goes in the first column: the label and/or the date, then the note, a line each. */
export function rowHeading(r: BreakdownRow): string {
  return [r.label, r.date ? longDay(r.date) : null, r.note].filter(Boolean).join("\n");
}
