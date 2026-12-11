// Replacing TeamTrack, stage 2a (7 Dec 2026): a crew booking's plan, roles down the side and days across.
// Each cell is how many people, their call and finish (a finish before the call runs past midnight),
// an optional second part for a split shift, notes and kit to bring. The summary counts shifts, people
// at peak, freelancers v crew, hotel rooms (freelancers only) and the cost at the rate card; the checks
// warn (never block) on less than 11 hours' rest and days over 14 hours. No database here, so the
// tests use it directly.

import { crewPay, freelancePay, dayCharge, DEFAULT_SAFE, type ClientCharge, type SafeRules } from "./crewPayRules.ts";

export const PLAN_STATUS = { quote: "Quote", pencil: "Pencil", confirmed: "Confirmed", cancelled: "Cancelled" } as const;
export type PlanStatus = keyof typeof PLAN_STATUS;
export const isPlanStatus = (v: unknown): v is PlanStatus => typeof v === "string" && Object.prototype.hasOwnProperty.call(PLAN_STATUS, v);

export const ROLE_TYPES = { freelancer: "Freelancer", crew: "Crew", staff: "Staff" } as const;
export type RoleType = keyof typeof ROLE_TYPES;
const isRoleType = (v: unknown): v is RoleType => typeof v === "string" && Object.prototype.hasOwnProperty.call(ROLE_TYPES, v);

/** The Crew Chief role. Optional (8 Dec 2026, Toby): only on a job that needs one. */
export const CREW_CHIEF = "Crew Chief";
export const DAY_LABELS = ["Travel", "Get-in", "Fit-up", "Tech", "Show", "Get-out", "Prep", "Build"];
/** Toby's safe-working rules (7 Dec 2026): warn under 11 hours' rest, or over a 14-hour day. */
// Defaults; the settings (Rates and IR35 › Safe working) can change them
export const MIN_REST_HOURS = DEFAULT_SAFE.minRest;
export const MAX_DAY_HOURS = DEFAULT_SAFE.maxDay;
/** A shift this short or shorter is paid at the half-day rate. */
export const HALF_DAY_HOURS = 5;
export const MAX_PLAN_DAYS = 60, MAX_PLAN_ROLES = 60, MAX_HEADCOUNT = 50;

export type PlanDay = { id: string; date: string | null; label: string };
// Skill ratings part B (7 Dec 2026): a role can need a skill at a level (1 Basic … 4 Expert); only people
// rated that or above can be picked, unless a named person overrides with a reason
export type PlanRole = { id: string; role: string; type: RoleType; kit: string | null; skillId?: number | null; minLevel?: number };
export type Part = { call: string | null; end: string | null };
export type Cell = { count: number; call: string | null; end: string | null; split: Part | null; notes: string | null; kit: string | null };
export type PlanContent = { days: PlanDay[]; roles: PlanRole[]; cells: Record<string, Cell> };

export const cellKey = (roleId: string, dayId: string) => `${roleId}:${dayId}`;
let seq = 0;
export const newPlanId = () => `${Date.now().toString(36)}${(seq++ % 1296).toString(36).padStart(2, "0")}${Math.random().toString(36).slice(2, 5)}`;

const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ").slice(0, max) : null);
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const isId = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9]{1,24}$/i.test(v);
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(`${v}T00:00:00Z`));
export const isTime = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const time = (v: unknown) => (isTime(v) ? v : null);
const DAY = 86_400_000;
export const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

/** A new plan: one day and no roles yet (a Crew Chief only if the job needs one). */
export function blankPlan(firstDate: string | null): PlanContent {
  const day = { id: newPlanId(), date: firstDate, label: "Get-in" };
  return { days: [day], roles: [], cells: {} };
}

/** Check and tidy what the editor sends. Cells for unknown roles or days, and empty cells, are dropped. */
export function cleanPlan(b: unknown, { template = false } = {}): { data: PlanContent } | { error: string } {
  const o = (b && typeof b === "object" ? b : {}) as Record<string, unknown>;
  const rawDays = Array.isArray(o.days) ? o.days : [], rawRoles = Array.isArray(o.roles) ? o.roles : [];
  if (!rawDays.length) return { error: "Add at least one day" };
  if (rawDays.length > MAX_PLAN_DAYS) return { error: `Up to ${MAX_PLAN_DAYS} days on one booking` };
  if (rawRoles.length > MAX_PLAN_ROLES) return { error: `Up to ${MAX_PLAN_ROLES} roles on one booking` };
  const days: PlanDay[] = [];
  for (const d of rawDays as Record<string, unknown>[]) {
    if (!d || !isId(d.id) || days.some(x => x.id === d.id)) return { error: "A day is missing its id" };
    const date = template ? null : isDay(d.date) ? d.date : null;
    if (!template && !date) return { error: "Give every day a date" };
    if (date && days.some(x => x.date === date)) return { error: `${date} is on the plan twice` };
    days.push({ id: d.id, date, label: str(d.label, 30) ?? "" });
  }
  if (!template) days.sort((a, b) => (a.date! < b.date! ? -1 : 1));
  const roles: PlanRole[] = [];
  for (const r of rawRoles as Record<string, unknown>[]) {
    if (!r || !isId(r.id) || roles.some(x => x.id === r.id)) return { error: "A role is missing its id" };
    const role = str(r.role, 80);
    if (!role) return { error: "Give every role a name" };
    const skillId = Number.isInteger(r.skillId) && (r.skillId as number) > 0 ? (r.skillId as number) : null;
    const minLevel = Number.isInteger(r.minLevel) && (r.minLevel as number) >= 1 && (r.minLevel as number) <= 4 ? (r.minLevel as number) : 1;
    roles.push({ id: r.id, role, type: isRoleType(r.type) ? r.type : "freelancer", kit: text(r.kit, 500), ...(skillId ? { skillId, minLevel } : {}) });
  }
  const cells: Record<string, Cell> = {};
  const rawCells = (o.cells && typeof o.cells === "object" ? o.cells : {}) as Record<string, Record<string, unknown>>;
  for (const r of roles) for (const d of days) {
    const c = rawCells[cellKey(r.id, d.id)];
    if (!c) continue;
    const count = Number(c.count);
    if (!Number.isInteger(count) || count < 0 || count > MAX_HEADCOUNT) return { error: `${r.role}: 0 to ${MAX_HEADCOUNT} people a day` };
    if (count === 0) continue;
    const s = c.split && typeof c.split === "object" ? c.split as Record<string, unknown> : null;
    const split = s && (time(s.call) || time(s.end)) ? { call: time(s.call), end: time(s.end) } : null;
    if (split && (!split.call || !split.end)) return { error: `${r.role}: a split shift's second part needs a call and a finish` };
    cells[cellKey(r.id, d.id)] = { count, call: time(c.call), end: time(c.end), split, notes: text(c.notes, 500), kit: text(c.kit, 500) };
  }
  return { data: { days, roles, cells } };
}

export function readPlan(raw: string | null | undefined): PlanContent {
  try {
    const o = JSON.parse(raw || "{}");
    return { days: Array.isArray(o.days) ? o.days : [], roles: Array.isArray(o.roles) ? o.roles : [], cells: o.cells && typeof o.cells === "object" ? o.cells : {} };
  } catch { return { days: [], roles: [], cells: {} }; }
}

const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/** Hours of one part: a finish at or before the call runs past midnight (a night shift). */
export const partHours = (p: Part) => (p.call && p.end ? ((mins(p.end) - mins(p.call) + 1440) % 1440 || 1440) / 60 : null);
export const isNight = (p: Part) => !!(p.call && p.end && mins(p.end) <= mins(p.call));
/** A shift's hours, both parts of a split; null without times. */
export function shiftHours(c: Cell): number | null {
  const a = partHours(c);
  if (a == null) return null;
  return a + (c.split ? partHours(c.split) ?? 0 : 0);
}
/** When the shift ends, in minutes from the start of its day (past 1440 after midnight). */
function endsAt(c: Cell): number | null {
  const last = c.split ?? c;
  if (!last.call || !last.end || !c.call) return null;
  const start = mins(c.call), lastCall = mins(last.call) < start ? mins(last.call) + 1440 : mins(last.call);
  const end = mins(last.end) <= mins(last.call) ? mins(last.end) + 1440 : mins(last.end);
  return end + (lastCall - mins(last.call));
}

export type Warning = { kind: "rest" | "long"; roleId: string; dayId: string; text: string };

/** Under the rest between a role's shift and its next day's call, or a day over the longest (11 and 14 hours unless set). Warnings only. */
export function planChecks(p: PlanContent, safe: SafeRules = DEFAULT_SAFE): Warning[] {
  const MAX_DAY_HOURS = safe.maxDay, MIN_REST_HOURS = safe.minRest;
  const out: Warning[] = [];
  for (const r of p.roles) {
    for (let i = 0; i < p.days.length; i++) {
      const d = p.days[i], c = p.cells[cellKey(r.id, d.id)];
      if (!c) continue;
      const h = shiftHours(c);
      if (h != null && h > MAX_DAY_HOURS) out.push({ kind: "long", roleId: r.id, dayId: d.id, text: `${r.role} on ${d.label || d.date}: ${h} hours, over the ${MAX_DAY_HOURS}-hour day` });
      const nd = p.days[i + 1], n = nd ? p.cells[cellKey(r.id, nd.id)] : null;
      if (!nd || !n || !n.call || (d.date && nd.date && addDays(d.date, 1) !== nd.date)) continue;
      const end = endsAt(c);
      if (end == null) continue;
      const rest = (1440 + mins(n.call) - end) / 60;
      if (rest < MIN_REST_HOURS) out.push({ kind: "rest", roleId: r.id, dayId: nd.id, text: `${r.role}: ${d.label || d.date} then ${nd.label || nd.date} call, ${Math.max(0, Math.round(rest * 10) / 10)} hours' rest for ${Math.min(c.count, n.count)} ${Math.min(c.count, n.count) === 1 ? "person" : "people"} (under ${MIN_REST_HOURS})` });
    }
  }
  return out;
}

export type RoleRate = { dayRate: number; halfDayRate: number; overtimeAfter: number | null; overtimeRate: number | null; hourRate?: number | null; minHours?: number | null; position?: string; workerType?: string; charge?: ClientCharge | null };

/**
 * What a shift costs one person of this type (Toby, 7 Dec 2026): crew by the hour (every hour, the
 * minimum call, the overnight uplift); freelancers by the day (half day to 6 hours, a day to 12, a
 * day and a half over 12); staff as before. Null when there's no rate for that way of paying.
 */
export function costFor(type: RoleType, c: Cell, rate: RoleRate, uplift = 0, safe: SafeRules = DEFAULT_SAFE): number | null {
  if (type === "crew") return crewPay(c, { hourRate: rate.hourRate ?? null, minHours: rate.minHours ?? null }, uplift, safe)?.amount ?? null;
  if (type === "freelancer") return freelancePay(shiftHours(c), rate).amount;
  return shiftCost(c, rate);
}

/** What a shift costs one person at the rate card: half day if short, overtime past the role's limit. */
export function shiftCost(c: Cell, rate: RoleRate): number {
  const h = shiftHours(c);
  const base = h != null && h <= HALF_DAY_HOURS ? rate.halfDayRate : rate.dayRate;
  const ot = h != null && rate.overtimeAfter != null && rate.overtimeRate != null && h > rate.overtimeAfter ? (h - rate.overtimeAfter) * rate.overtimeRate : 0;
  return Math.round((base + ot) * 100) / 100;
}

export type Summary = {
  shifts: number; peak: number; peakDay: string | null;
  people: Record<RoleType, number>; rooms: number; roomNights: number;
  cost: number; unpriced: string[]; quoted: number | null;
  /** What the client would be charged at the rate card, and the roles with no charge on it (7 Dec 2026). */
  charge: number; uncharged: string[];
};

/**
 * The live summary. People of each type = the most needed on any day, role by role. Hotels are for
 * freelancers only: a room a night for each freelancer working a day that's followed by another working
 * day of theirs (they go home after the last). Cost: every shift at the rate card; roles with no rate
 * are listed as unpriced.
 */
export function planSummary(p: PlanContent, rateFor: (role: string) => RoleRate | null, quoted: number | null = null, uplift = 0, safe: SafeRules = DEFAULT_SAFE): Summary {
  let shifts = 0, peak = 0, peakDay: string | null = null, cost = 0, roomNights = 0, charge = 0;
  const uncharged = new Set<string>();
  const people: Record<RoleType, number> = { freelancer: 0, crew: 0, staff: 0 };
  const unpriced = new Set<string>();
  const perDayFree = new Map<string, number>();
  for (const d of p.days) {
    let n = 0;
    for (const r of p.roles) n += p.cells[cellKey(r.id, d.id)]?.count ?? 0;
    if (n > peak) { peak = n; peakDay = d.label ? `${d.label}${d.date ? ` ${d.date}` : ""}` : d.date; }
  }
  for (const r of p.roles) {
    const rate = rateFor(r.role);
    let most = 0;
    p.days.forEach((d, i) => {
      const c = p.cells[cellKey(r.id, d.id)];
      if (!c) return;
      shifts += c.count;
      most = Math.max(most, c.count);
      const each = rate ? costFor(r.type, c, rate, uplift, safe) : null;
      if (each != null) cost += c.count * each; else unpriced.add(r.role);
      const ch = rate?.charge;
      if (ch?.chargeUnit !== "job") { const x = ch ? dayCharge(ch, shiftHours(c)) : null; if (x != null) charge += c.count * x; else if (c.count) uncharged.add(r.role); }
      if (r.type === "freelancer") {
        perDayFree.set(d.id, (perDayFree.get(d.id) ?? 0) + c.count);
        const nd = p.days[i + 1], next = nd ? p.cells[cellKey(r.id, nd.id)] : null;
        if (next) roomNights += Math.min(c.count, next.count);
      }
    });
    people[r.type] += most;
    // Charged for the job: once for each person on the role
    if (rate?.charge?.chargeUnit === "job" && rate.charge.chargeRate != null) charge += most * rate.charge.chargeRate;
  }
  return { shifts, peak, peakDay, people, rooms: Math.max(0, ...perDayFree.values()), roomNights, cost: Math.round(cost * 100) / 100, unpriced: [...unpriced], quoted, charge: Math.round(charge * 100) / 100, uncharged: [...uncharged] };
}

/** As a template: the dates come off, the labels, roles, times, notes and kit stay. */
export const asTemplate = (p: PlanContent): PlanContent => ({ ...p, days: p.days.map(d => ({ ...d, date: null })) });

/** A template or past booking laid on new dates: its days in order, the first on `start`, keeping the gaps. */
export function onDates(p: PlanContent, start: string): PlanContent {
  const first = p.days.find(d => d.date)?.date ?? null;
  const days = p.days.map((d, i) => ({ ...d, date: first && d.date ? addDays(start, Math.round((Date.parse(`${d.date}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / DAY)) : addDays(start, i) }));
  return { ...p, days };
}

/** A show's staffing coster: each position a role, each dated day a day, the people on it that day the headcount. */
export function fromCoster(c: { days: { id: string; label: string; date: string | null }[]; rows: { position: string; days: Record<string, number> }[] }): PlanContent {
  const days = c.days.filter(d => d.date).map(d => ({ id: newPlanId(), date: d.date, label: d.label, from: d.id }));
  const roles: PlanRole[] = [], cells: Record<string, Cell> = {};
  for (const row of c.rows) {
    const name = row.position.trim();
    if (!name || name.toLowerCase() === "contingency") continue;
    let r = roles.find(x => x.role.toLowerCase() === name.toLowerCase());
    for (const d of days) {
      if (!(Number(row.days[d.from]) > 0)) continue;
      if (!r) { r = { id: newPlanId(), role: name, type: "freelancer", kit: null }; roles.push(r); }
      const k = cellKey(r.id, d.id);
      cells[k] = { count: (cells[k]?.count ?? 0) + 1, call: null, end: null, split: null, notes: null, kit: null };
    }
  }
  return { days: days.map(d => ({ id: d.id, date: d.date, label: d.label })), roles, cells };
}

/** A hire's crew lines: each a role, its people on each of its days from the first. */
export function fromCrewLines(lines: { role: string; people: number; days: number; first: string; call?: string | null; end?: string | null }[]): PlanContent {
  const dates = [...new Set(lines.flatMap(l => Array.from({ length: Math.max(1, Math.ceil(l.days)) }, (_, i) => addDays(l.first, i))))].sort();
  const days = dates.map(date => ({ id: newPlanId(), date, label: "" }));
  const roles: PlanRole[] = [], cells: Record<string, Cell> = {};
  for (const l of lines) {
    let r = roles.find(x => x.role.toLowerCase() === l.role.trim().toLowerCase());
    if (!r) { r = { id: newPlanId(), role: l.role.trim(), type: "freelancer", kit: null }; roles.push(r); }
    for (let i = 0; i < Math.max(1, Math.ceil(l.days)); i++) {
      const d = days.find(x => x.date === addDays(l.first, i))!;
      const k = cellKey(r.id, d.id);
      // The line's start and finish times (8 Dec 2026) are the day's call and finish
      cells[k] = { count: Math.min(MAX_HEADCOUNT, (cells[k]?.count ?? 0) + Math.max(1, l.people)), call: l.call ?? cells[k]?.call ?? null, end: l.end ?? cells[k]?.end ?? null, split: null, notes: null, kit: null };
    }
  }
  return { days, roles, cells };
}

/**
 * A crew quote's lines brought over to its booking again after the quote changed (11 Dec 2026, Toby).
 * The quote decides the days, roles, numbers and times: days are matched by date and roles by name, so
 * their ids (and the people picked on them) stay put, and a cell's split, notes and kit are kept. A role
 * and day the quote no longer has is dropped, unless someone is still on it (`held`): that stays, and is
 * listed in `gone` so the booking can say "the quote no longer has this".
 */
export function mergeQuoteIntoPlan(before: PlanContent, quote: PlanContent, held: { roleId: string; dayIds: string[] }[]): { content: PlanContent; gone: { role: string; date: string | null }[] } {
  const dayByDate = new Map(before.days.filter(d => d.date).map(d => [d.date!, d]));
  const roleByName = new Map(before.roles.map(r => [r.role.trim().toLowerCase(), r]));
  const dayId = new Map<string, string>(), roleId = new Map<string, string>(); // quote id → booking id
  const days: PlanDay[] = quote.days.map(d => { const was = d.date ? dayByDate.get(d.date) : undefined; dayId.set(d.id, was?.id ?? d.id); return was ? { ...was } : { ...d }; });
  const roles: PlanRole[] = quote.roles.map(r => { const was = roleByName.get(r.role.trim().toLowerCase()); roleId.set(r.id, was?.id ?? r.id); return was ? { ...was } : { ...r }; });
  const cells: Record<string, Cell> = {};
  for (const [k, c] of Object.entries(quote.cells)) {
    const [qr, qd] = k.split(":");
    const key = cellKey(roleId.get(qr) ?? qr, dayId.get(qd) ?? qd);
    const was = before.cells[key];
    cells[key] = { ...c, split: was?.split ?? c.split, notes: was?.notes ?? c.notes, kit: was?.kit ?? c.kit };
  }
  // Someone still on a role and day the quote no longer has: keep it on the booking, and say so
  const gone: { role: string; date: string | null }[] = [];
  for (const h of held) for (const d of h.dayIds) {
    const key = cellKey(h.roleId, d);
    if (cells[key]) continue;
    const role = before.roles.find(r => r.id === h.roleId), day = before.days.find(x => x.id === d);
    if (!role || !day) continue;
    if (!roles.some(r => r.id === role.id)) roles.push({ ...role });
    if (!days.some(x => x.id === day.id)) days.push({ ...day });
    cells[key] = before.cells[key] ?? { count: 1, call: null, end: null, split: null, notes: null, kit: null };
    if (!gone.some(g => g.role === role.role && g.date === day.date)) gone.push({ role: role.role, date: day.date });
  }
  days.sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"));
  return { content: { days, roles, cells }, gone };
}
