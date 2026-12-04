// Staffing costers (crewing on productions, 3 Dec 2026): the PM's day-by-day crew costing, like
// PSG's spreadsheet. Columns are days (each with a label such as "Travel / In" or "Prep" and a
// date, or no date for paperwork/advance); rows are positions grouped by department, each with a
// day rate and how much of each day they work (1, 0.5…). Row total = days × rate. Kept free of the
// database so the tests can check the sums.

export type CosterDay = { id: string; label: string; date: string | null };
export type CosterDept = { id: string; name: string; code: string | null };
export type CosterRow = { id: string; deptId: string; position: string; crewId: number | null; name: string | null; rate: number | null; days: Record<string, number> };
export type CosterContent = { days: CosterDay[]; departments: CosterDept[]; rows: CosterRow[]; notes: string | null };

export const COSTER_STATUS = { draft: "Draft", sent: "Waiting for sign-off", changes: "Changes asked for", signed_off: "Signed off" } as const;
export type CosterStatus = keyof typeof COSTER_STATUS;
export const SIGNOFF_ROUTE = { client: "The producer (emailed link)", psg: "Someone at PSG", manual: "Agreed outside the Hub" } as const;
export const DEFAULT_NOTES = "Travel charged at cost: £0.55 a mile or standard class rail fare.\nHotel accommodation provided with breakfast.";
export const MAX_DAYS = 60, MAX_ROWS = 200, MAX_DEPTS = 20;
/** Every department ends with a Contingency row (5 Dec 2026): an ordinary row, with a rate and days. */
export const CONTINGENCY = "Contingency";
export const isContingency = (position: string | null | undefined) => (position ?? "").trim().toLowerCase() === "contingency";
/** A department's rows with its Contingency row last (added, with no rate, if it has none). */
export function contingencyLast<T extends { position: string }>(rows: T[], make: () => T): T[] {
  const others = rows.filter(r => !isContingency(r.position)), cont = rows.filter(r => isContingency(r.position));
  return [...others, ...(cont.length ? cont : [make()])];
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ").slice(0, max) : null);
const isId = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9]{1,24}$/i.test(v);
let seq = 0;
export const newId = () => `${Date.now().toString(36)}${(seq++ % 1296).toString(36).padStart(2, "0")}${Math.random().toString(36).slice(2, 6)}`;
const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(`${v}T00:00:00Z`)) ? v : null);

/**
 * Check and tidy what the editor sends. Unknown ids are dropped. A cell is 0 to 99 (to 2 decimal
 * places: days, or more than one person's days). Blank cells, positions, names and rates are fine.
 */
export function cleanContent(b: Record<string, unknown>): { data: CosterContent } | { error: string } {
  const rawDays = Array.isArray(b.days) ? b.days : [];
  const rawDepts = Array.isArray(b.departments) ? b.departments : [];
  const rawRows = Array.isArray(b.rows) ? b.rows : [];
  if (rawDays.length > MAX_DAYS) return { error: `Up to ${MAX_DAYS} days on one coster` };
  if (rawDepts.length > MAX_DEPTS) return { error: `Up to ${MAX_DEPTS} departments` };
  if (rawRows.length > MAX_ROWS) return { error: `Up to ${MAX_ROWS} rows` };
  const days: CosterDay[] = [];
  for (const d of rawDays as Record<string, unknown>[]) {
    if (!d || !isId(d.id) || days.some(x => x.id === d.id)) return { error: "A day is missing its id" };
    if (d.date != null && d.date !== "" && !day(d.date)) return { error: "A day's date isn't a date" };
    days.push({ id: d.id, label: str(d.label, 30) ?? "", date: day(d.date) });
  }
  const departments: CosterDept[] = [];
  for (const d of rawDepts as Record<string, unknown>[]) {
    if (!d || !isId(d.id) || departments.some(x => x.id === d.id)) return { error: "A department is missing its id" };
    const name = str(d.name, 60);
    if (!name) return { error: "Give every department a name" };
    if (departments.some(x => x.name.toLowerCase() === name.toLowerCase())) return { error: `${name} is on the coster twice` };
    departments.push({ id: d.id, name, code: str(d.code, 30) });
  }
  const dayIds = new Set(days.map(d => d.id)), deptIds = new Set(departments.map(d => d.id));
  const rows: CosterRow[] = [];
  for (const r of rawRows as Record<string, unknown>[]) {
    if (!r || !isId(r.id) || rows.some(x => x.id === r.id)) return { error: "A row is missing its id" };
    if (!isId(r.deptId) || !deptIds.has(r.deptId)) return { error: "Every row needs a department" };
    const position = str(r.position, 80) ?? "";
    const what = position || "A row with no position";
    let rate: number | null = null;
    const rawRate = typeof r.rate === "string" ? r.rate.replace(/[£,\s]/g, "") : r.rate;
    if (rawRate != null && rawRate !== "") {
      rate = Number(rawRate);
      if (!Number.isFinite(rate) || rate < 0 || rate > 100000) return { error: `${what}: the rate must be a number of 0 or more` };
      rate = r2(rate);
    }
    const worked: Record<string, number> = {};
    for (const [k, v] of Object.entries((r.days && typeof r.days === "object" ? r.days : {}) as Record<string, unknown>)) {
      if (!dayIds.has(k) || v === "" || v == null) continue;
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0 || n > 99) return { error: `${what}: each cell is a number from 0 to 99 (e.g. 0.5, 1 or 3)` };
      if (n) worked[k] = r2(n);
    }
    const crewId = r.crewId == null || r.crewId === "" ? null : Number(r.crewId);
    if (crewId !== null && !(Number.isInteger(crewId) && crewId > 0)) return { error: `${what}: pick someone from the crew list` };
    rows.push({ id: r.id, deptId: r.deptId, position, crewId, name: crewId ? null : str(r.name, 80), rate, days: worked });
  }
  const notes = typeof b.notes === "string" && b.notes.trim() ? b.notes.trim().slice(0, 2000) : null;
  return { data: { days, departments, rows, notes } };
}

/** Days worked and cost: per row, per department and in all. */
export function costerTotals(c: Pick<CosterContent, "departments" | "rows" | "days">) {
  const dayIds = new Set(c.days.map(d => d.id));
  const n = (v: unknown) => { const x = Number(typeof v === "string" ? v.replace(/[£,\s]/g, "") : v); return Number.isFinite(x) ? x : 0; }; // the editor holds what's being typed (e.g. "£1,250")
  const rows = c.rows.map(r => {
    const days = r2(Object.entries(r.days).filter(([k]) => dayIds.has(k)).reduce((a, [, v]) => a + n(v), 0));
    return { id: r.id, deptId: r.deptId, days, total: r2(days * n(r.rate)) };
  });
  const departments = c.departments.map(d => {
    const mine = rows.filter(r => r.deptId === d.id);
    return { id: d.id, name: d.name, code: d.code, days: r2(mine.reduce((a, r) => a + r.days, 0)), total: r2(mine.reduce((a, r) => a + r.total, 0)) };
  });
  const perDay = c.days.map(d => ({ id: d.id, people: c.rows.filter(r => n(r.days[d.id]) > 0).length, cost: r2(c.rows.reduce((a, r) => a + n(r.days[d.id]) * n(r.rate), 0)) }));
  return { rows, departments, perDay, days: r2(rows.reduce((a, r) => a + r.days, 0)), total: r2(rows.reduce((a, r) => a + r.total, 0)) };
}

/** Public liability for someone from the crew list: covered through the last dated day? */
export function pliState(expiry: Date | string | null | undefined, days: CosterDay[]): "yes" | "expires" | "no" {
  if (!expiry) return "no";
  const dated = days.map(d => d.date).filter(Boolean).sort() as string[];
  const until = dated.length ? Date.parse(`${dated[dated.length - 1]}T00:00:00Z`) : Date.now();
  return new Date(expiry).getTime() >= until ? "yes" : "expires";
}

/**
 * The standard setup new costers start from (4 Dec 2026): departments with their account codes,
 * positions with day rates, the notes, and the run of day labels. No people, dates or days worked.
 * PSG's original (from the spreadsheet) until someone saves a coster as the standard setup.
 */
export type CosterTemplate = {
  days: { label: string; dated: boolean }[];
  departments: { name: string; code: string | null; rows: { position: string; rate: number | null }[] }[];
  notes: string | null;
};
export const PSG_TEMPLATE: CosterTemplate = {
  days: [{ label: "Paperwork / Advance", dated: false }, { label: "Travel / In", dated: true }, { label: "In", dated: true }],
  departments: ([
    ["Carpenters", [["Production Carpenter Lead", 355], ["Production Carpenter", 355], ["Contingency", 350]]],
    ["Lighting", [["Production Electrician", 375], ["Production Electrician", 355], ["Lighting Programmer", 375], ["Contingency", null]]],
    ["Sound", [["Production Sound Engineer", 385], ["Production Sound Engineer 2", 355], ["Contingency", 355]]],
    ["Video", [["Lead Production Video Engineer", null], ["Production Video Engineer", null], ["Video Programmer", 385], ["Video Systems Engineer", 385], ["Contingency", null]]],
  ] as [string, [string, number | null][]][]).map(([name, rows]) => ({ name, code: null, rows: rows.map(([position, rate]) => ({ position, rate })) })),
  notes: DEFAULT_NOTES,
};

/** A coster's layout as the standard setup (people, dates and days worked left out). */
export function templateFrom(c: CosterContent): CosterTemplate {
  // Day labels up to the last one that has a label (trailing blank days aren't part of the pattern)
  let end = c.days.length;
  while (end > 0 && !c.days[end - 1].label) end--;
  return {
    days: c.days.slice(0, end).map(d => ({ label: d.label, dated: !!d.date })),
    departments: c.departments.map(d => ({ name: d.name, code: d.code, rows: c.rows.filter(r => r.deptId === d.id).map(r => ({ position: r.position, rate: r.rate == null ? null : Number(r.rate) })) })),
    notes: c.notes,
  };
}

/** A saved standard setup, checked (it's read back from the database). */
export function parseTemplate(v: unknown): CosterTemplate | null {
  const t = v as Partial<CosterTemplate> | null;
  if (!t || !Array.isArray(t.departments) || !Array.isArray(t.days)) return null;
  const s = (x: unknown, max: number) => (typeof x === "string" ? x.slice(0, max) : "");
  return {
    days: t.days.slice(0, MAX_DAYS).map(d => ({ label: s(d?.label, 30), dated: !!d?.dated })),
    departments: t.departments.slice(0, MAX_DEPTS).filter(d => s(d?.name, 60).trim()).map(d => ({
      name: s(d.name, 60), code: s(d.code, 30) || null,
      rows: (Array.isArray(d.rows) ? d.rows : []).slice(0, MAX_ROWS).filter(r => s(r?.position, 80).trim()).map(r => ({ position: s(r.position, 80), rate: typeof r.rate === "number" && Number.isFinite(r.rate) && r.rate >= 0 ? r.rate : null })),
    })),
    notes: typeof t.notes === "string" ? t.notes.slice(0, 2000) : null,
  };
}

/**
 * A fresh coster: from the standard setup (template) or empty. The undated days in the setup (such
 * as Paperwork / Advance) come first; then `count` days from the start date, labelled in turn.
 */
export function starterContent(o: { template: boolean; start?: string | null; count?: number; setup?: CosterTemplate | null }): CosterContent {
  const setup = o.setup ?? PSG_TEMPLATE;
  const start = day(o.start ?? null);
  const n = Math.min(Math.max(o.count ?? 8, 1), 31);
  const undated = o.template ? setup.days.filter(d => !d.dated) : [{ label: "Paperwork / Advance", dated: false }];
  const datedLabels = o.template ? setup.days.filter(d => d.dated).map(d => d.label) : ["Travel / In", "In"];
  const days: CosterDay[] = undated.map(d => ({ id: newId(), label: d.label, date: null }));
  for (let i = 0; i < n; i++) {
    const date = start ? new Date(Date.parse(`${start}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10) : null;
    days.push({ id: newId(), label: datedLabels[i] ?? "", date });
  }
  if (!o.template) return { days, departments: [], rows: [], notes: DEFAULT_NOTES };
  const departments: CosterDept[] = [], rows: CosterRow[] = [];
  for (const dep of setup.departments) {
    const d = { id: newId(), name: dep.name, code: dep.code };
    departments.push(d);
    for (const r of contingencyLast(dep.rows, () => ({ position: CONTINGENCY, rate: null }))) rows.push({ id: newId(), deptId: d.id, position: r.position, crewId: null, name: null, rate: r.rate, days: {} });
  }
  return { days, departments, rows, notes: setup.notes };
}

const shiftDate = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * Put a new day straight before or after another (5 Dec 2026). It takes the day before or after
 * that day's date (no date if that day has none). Days it would clash with move along one at a time,
 * only as far as needed: a later gap (a day off) soaks it up. Days worked on the others don't change.
 */
export function insertDay(c: CosterContent, nextTo: string, where: "before" | "after", id = newId()): CosterContent {
  const i = c.days.findIndex(d => d.id === nextTo);
  if (i < 0 || c.days.length >= MAX_DAYS) return c;
  const base = c.days[i].date;
  const fresh: CosterDay = { id, label: "", date: base ? shiftDate(base, where === "after" ? 1 : -1) : null };
  const days = [...c.days];
  const at = where === "after" ? i + 1 : i;
  days.splice(at, 0, fresh);
  if (fresh.date) {
    if (where === "after") {
      let prev = fresh.date;
      for (let k = at + 1; k < days.length; k++) {
        const d = days[k].date;
        if (!d) continue;
        if (d > prev) break;
        days[k] = { ...days[k], date: shiftDate(prev, 1) };
        prev = days[k].date!;
      }
    } else {
      let next = fresh.date;
      for (let k = at - 1; k >= 0; k--) {
        const d = days[k].date;
        if (!d) continue;
        if (d < next) break;
        days[k] = { ...days[k], date: shiftDate(next, -1) };
        next = days[k].date!;
      }
    }
  }
  return { ...c, days };
}

/** A copy with new ids (copying a coster to start another). */
export function copyContent(c: CosterContent): CosterContent {
  const dayMap = new Map(c.days.map(d => [d.id, newId()])), deptMap = new Map(c.departments.map(d => [d.id, newId()]));
  return {
    notes: c.notes,
    days: c.days.map(d => ({ ...d, id: dayMap.get(d.id)! })),
    departments: c.departments.map(d => ({ ...d, id: deptMap.get(d.id)! })),
    rows: c.rows.map(r => ({ ...r, id: newId(), deptId: deptMap.get(r.deptId)!, days: Object.fromEntries(Object.entries(r.days).filter(([k]) => dayMap.has(k)).map(([k, v]) => [dayMap.get(k)!, v])) })),
  };
}

/** The same content, for spotting a change after it was sent or signed off. */
export const contentKey = (c: CosterContent) => JSON.stringify([c.days, c.departments, c.rows, c.notes]);
