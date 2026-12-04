// Crew booking part 2 (5 Dec 2026): a staffing coster row becomes a run of days. One crew job (or
// one place on the production's crew list) covers the whole run: each day the row works, with how
// much of it (0.5 is a half day, paid half). Pay = the day rate × the days. Shared by the server,
// the pages and the tests; no server imports.
import { isContingency, type CosterContent, type CosterRow } from "./staffingCoster.ts";

export type RunDay = { label: string; date: string | null; days: number };

const r2 = (n: number) => Math.round(n * 100) / 100;

/** The days a coster row works, in the coster's order. */
export function rowRun(c: Pick<CosterContent, "days">, row: Pick<CosterRow, "days">): RunDay[] {
  return c.days.filter(d => Number(row.days[d.id]) > 0).map(d => ({ label: d.label, date: d.date, days: r2(Number(row.days[d.id])) }));
}

/** A saved run, read back safely. */
export function parseRun(s: string | null | undefined): RunDay[] | null {
  if (!s) return null;
  try {
    const v = JSON.parse(s);
    if (!Array.isArray(v)) return null;
    return v.filter(d => d && typeof d === "object").map(d => ({ label: typeof d.label === "string" ? d.label : "", date: typeof d.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.date) ? d.date : null, days: Number(d.days) > 0 ? r2(Number(d.days)) : 0 })).filter(d => d.days > 0);
  } catch { return null; }
}

export const runTotal = (run: RunDay[]) => r2(run.reduce((a, d) => a + d.days, 0));

/** The first and last dated days of a run (null when none of its days has a date). */
export function runSpan(run: RunDay[]): { first: string; last: string } | null {
  const dated = run.map(d => d.date).filter((x): x is string => !!x).sort();
  return dated.length ? { first: dated[0], last: dated[dated.length - 1] } : null;
}

/** "1", "½", "2½" */
export const daysText = (n: number) => {
  const whole = Math.floor(n), frac = r2(n - whole);
  if (frac === 0.5) return whole ? `${whole}½` : "½";
  return String(n);
};
export const daysWord = (n: number) => `${daysText(n)} ${n <= 1 ? "day" : "days"}`;

const short = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const long = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** "Mon 8 Dec to Fri 12 Dec (5 days)", or "Mon 8 Dec (1 day)", or "2 days" with no dates. */
export function runLabel(run: RunDay[], longForm = false): string {
  const s = runSpan(run), f = longForm ? long : short;
  const span = !s ? "" : s.first === s.last ? f(s.first) : `${f(s.first)} to ${f(s.last)}`;
  return span ? `${span} (${daysWord(runTotal(run))})` : daysWord(runTotal(run));
}

/** One line per day for the crew: "Mon 8 Dec · Travel / In · ½ day". */
export const runLines = (run: RunDay[]) => run.map(d => [d.date ? short(d.date) : "Date to be confirmed", d.label || null, d.days === 1 ? null : daysWord(d.days)].filter(Boolean).join(" · "));

/** What someone is paid for the run: the day rate × the days. */
export const runPay = (dayRate: number | null, run: RunDay[]) => (dayRate == null ? null : r2(dayRate * runTotal(run)));

const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
/** "£250 a day × 5½ days = £1,375" */
export const runPayLabel = (dayRate: number | null, run: RunDay[]) => (dayRate == null ? null : `${gbp(dayRate)} a day × ${daysWord(runTotal(run))} = ${gbp(runPay(dayRate, run)!)}`);

// ── Moving a signed-off coster's rows into crewing ──────────────────────────
export const MOVE_VIA = { psg: "Via PSG", company: "Via a company", direct: "Direct with the producer" } as const;
export type MoveVia = keyof typeof MOVE_VIA;

/** Rows that can be booked: not Contingency (never offered), and working at least one day. */
export function bookableRows(c: CosterContent) {
  const dept = new Map(c.departments.map(d => [d.id, d.name]));
  return c.rows.filter(r => !isContingency(r.position) && rowRun(c, r).length > 0).map(r => ({ row: r, department: dept.get(r.deptId) ?? "", run: rowRun(c, r) }));
}

export type NewCrew = { name: string; email: string | null; phone: string | null };
export type Move = { rowId: string; via: MoveVia; viaCompany: string | null; payRate: number | null; crewIds: number[]; newCrew: NewCrew | null; callTime: string | null; location: string | null; notes: string | null };

const txt = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ").slice(0, max) : null);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Check one row's move. Via PSG: offered to the row's person, else to a shortlist picked from the
 * crew list (crewIds). A name typed on the coster (not from the crew list) is added to the crew list
 * first, with an email or phone (newCrew). Via a company or direct: on the crew list by name, so it
 * needs a person; a company needs its name.
 */
export function cleanMove(raw: Record<string, unknown>, row: CosterRow): { data: Move } | { error: string } {
  const what = row.position || "A row";
  const via = raw.via;
  if (via !== "psg" && via !== "company" && via !== "direct") return { error: `${what}: pick how they're booked` };
  const viaCompany = via === "company" ? txt(raw.viaCompany, 120) : null;
  if (via === "company" && !viaCompany) return { error: `${what}: name the company they're booked through` };
  let payRate: number | null = null;
  if (via === "psg" && raw.payRate != null && raw.payRate !== "") {
    const n = Number(typeof raw.payRate === "string" ? raw.payRate.replace(/[£,\s]/g, "") : raw.payRate);
    if (!Number.isFinite(n) || n < 0 || n > 10000) return { error: `${what}: pay is a day rate from £0 to £10,000` };
    payRate = r2(n);
  }
  if (via === "psg" && payRate == null) return { error: `${what}: give their day rate (what PSG pays them)` };
  let newCrew: NewCrew | null = null;
  if (!row.crewId && row.name) {
    const n = (raw.newCrew ?? {}) as Record<string, unknown>;
    const email = txt(n.email, 200), phone = txt(n.phone, 40);
    if (email && !EMAIL.test(email)) return { error: `${row.name}: that email doesn't look right` };
    if (!email && !phone) return { error: `${row.name} isn't on the crew list yet: give their email or phone to add them` };
    newCrew = { name: row.name, email: email?.toLowerCase() ?? null, phone };
  }
  const crewIds = via === "psg" && !row.crewId && !row.name && Array.isArray(raw.crewIds) ? [...new Set(raw.crewIds.map(Number).filter(x => Number.isInteger(x) && x > 0))] : [];
  if (via === "psg" && !row.crewId && !row.name && !crewIds.length) return { error: `${what}: no one's named, so pick who to ask` };
  if (crewIds.length > 50) return { error: `${what}: ask up to 50 people` };
  if (via !== "psg" && !row.crewId && !row.name) return { error: `${what}: name who's coming on the coster first` };
  const callTime = typeof raw.callTime === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.callTime) ? raw.callTime : null;
  const notes = typeof raw.notes === "string" && raw.notes.trim() ? raw.notes.trim().slice(0, 2000) : null;
  return { data: { rowId: row.id, via, viaCompany, payRate, crewIds, newCrew, callTime, location: txt(raw.location, 200), notes } };
}
