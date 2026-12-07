// Replacing TeamTrack, stage 2c (7 Dec 2026): the crew grid. People down the side (typed freelancer,
// crew or staff), days across, each day coloured by their crew booking status, with their other work
// (shows, hires, crew jobs), leave and can't-work days. A clash is two different jobs on one day, or
// work on a day they're off. Shared by the server, the page and the tests (no server imports).
// Stage 5e: bank holidays (England and Wales) are shaded on the grid; days crew mark themselves
// "Not available" in the crew app show as Not available (no approval, Toby 7 Dec 2026).
import { BANK_HOLIDAYS } from "./leave.ts";

/** A bank holiday in England and Wales (shaded on the grid). */
export const isBankHoliday = (iso: string) => BANK_HOLIDAYS.has(iso);

export type GridKind = "booking" | "work" | "leave" | "off";
export type GridEntry = {
  kind: GridKind; label: string; sub?: string | null; href?: string | null;
  status?: string | null; // a crew booking's pick status
  group: string; // one job: two entries of one group never clash
  days: string[]; pending?: boolean;
};
export type GridPerson = { key: string; id: number; kind: "crew" | "staff"; name: string; type: string; discipline: string | null; entries: GridEntry[] };

/** Booking status colours, light enough to read text on, in both themes (CSS classes). */
export const STATUS_CELL: Record<string, string> = {
  quote: "bg-slate-500/40 text-slate-100",
  pencil: "bg-yellow-600/50 text-yellow-50",
  confirmed: "bg-green-700/60 text-green-50",
  sheet_sent: "bg-blue-700/60 text-blue-50",
  times_confirmed: "bg-emerald-800/70 text-emerald-50",
};
export const KIND_CELL: Record<Exclude<GridKind, "booking">, string> = { work: "bg-indigo-900/60 text-indigo-100", leave: "bg-purple-900/60 text-purple-100", off: "bg-red-950/70 text-red-200" };
export const cellClass = (e: GridEntry) => (e.kind === "booking" ? STATUS_CELL[e.status ?? ""] ?? STATUS_CELL.quote : KIND_CELL[e.kind]);

const DAY = 86_400_000;
const ms = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
export const MAX_WEEKS = 8;

/** The days shown: `weeks` whole weeks from the Monday on or before `from`. */
export function gridDays(from: string, weeks: number) {
  const t = ms(from), wd = new Date(t).getUTCDay();
  const start = t - ((wd + 6) % 7) * DAY;
  return Array.from({ length: Math.max(1, Math.min(MAX_WEEKS, weeks)) * 7 }, (_, i) => iso(start + i * DAY));
}
/** Every date from one day to another, both included. */
export function span(from: string, to: string) {
  const out: string[] = [];
  for (let t = ms(from); t <= ms(to) && out.length < 400; t += DAY) out.push(iso(t));
  return out;
}

/** What's on each day for one person. */
export function byDay(p: GridPerson, days: string[]) {
  const out: Record<string, GridEntry[]> = {};
  for (const d of days) out[d] = p.entries.filter(e => e.days.includes(d));
  return out;
}

/** A clash day: two different jobs, or a job on a day they're on leave or can't work. Quotes (not told) don't count. */
export function clashOn(entries: GridEntry[]) {
  const jobs = entries.filter(e => (e.kind === "booking" && e.status !== "quote") || e.kind === "work");
  const groups = new Set(jobs.map(e => e.group));
  return groups.size > 1 || (groups.size > 0 && entries.some(e => e.kind === "leave" || e.kind === "off"));
}

export type Clash = { person: string; key: string; date: string; what: string[] };
/** Every clash on the grid, for the banner. */
export function clashes(people: GridPerson[], days: string[]): Clash[] {
  const out: Clash[] = [];
  for (const p of people) {
    const bd = byDay(p, days);
    for (const d of days) if (clashOn(bd[d])) out.push({ person: p.name, key: p.key, date: d, what: [...new Set(bd[d].map(e => e.label))] });
  }
  return out;
}

export type GridFilter = { types?: string[]; statuses?: string[]; q?: string; busyOnly?: boolean; clashOnly?: boolean };
/** The rows to show: by worker type, search, booking status, people with something on, or with a clash. */
export function filterPeople(people: GridPerson[], days: string[], f: GridFilter) {
  const q = (f.q ?? "").trim().toLowerCase();
  return people.filter(p => {
    if (f.types?.length && !f.types.includes(p.type)) return false;
    if (q && !p.name.toLowerCase().includes(q) && !(p.discipline ?? "").toLowerCase().includes(q)) return false;
    const inView = p.entries.filter(e => e.days.some(d => days.includes(d)));
    if (f.statuses?.length && !inView.some(e => e.kind === "booking" && f.statuses!.includes(e.status ?? ""))) return false;
    if (f.busyOnly && !inView.some(e => e.kind === "booking" || e.kind === "work")) return false;
    if (f.clashOnly && !clashes([p], days).length) return false;
    return true;
  });
}

/** Rows in order: people with bookings first, then by type (freelancer, crew, staff), then name. */
export function sortPeople(people: GridPerson[], days: string[]) {
  const order: Record<string, number> = { freelancer: 0, crew: 1, staff: 2 };
  const booked = (p: GridPerson) => (p.entries.some(e => e.kind === "booking" && e.days.some(d => days.includes(d))) ? 0 : 1);
  return [...people].sort((a, b) => booked(a) - booked(b) || (order[a.type] ?? 3) - (order[b.type] ?? 3) || a.name.localeCompare(b.name));
}
