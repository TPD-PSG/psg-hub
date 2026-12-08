// Crew capacity on a quote (8 Dec 2026): for each role on each day of a crew quote, how many people in
// the crew directory do that role, how many of them are free that day (not booked elsewhere, not on
// leave, not marked as can't work), and how many places other bookings still want filled for the role
// that day. A hint for "could we staff this?", the same rules as the crew plan's picker; never a block.
import { prisma } from "@/lib/prisma";
import { crewItems } from "@/lib/plannerServer";
import { readSkills } from "@/lib/crewCore";
import { readPlan, cellKey } from "@/lib/crewPlanCore";
import { FILLS, blockedDates, doesRole, readIds } from "@/lib/crewPickCore";

export type CapacityLine = { role: string; date: string; days?: number; people: number };
export type CapacityRow = { role: string; date: string; needed: number; inDirectory: number; free: number; wantedElsewhere: number; short: number; freeNames: string[] };

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Check what the page sends: up to 200 lines of a role, a first day, days in a row and people. */
export function readCapacityLines(raw: unknown): CapacityLine[] | { error: string } {
  if (!Array.isArray(raw) || raw.length > 200) return { error: "Send up to 200 crew lines" };
  const out: CapacityLine[] = [];
  for (const x of raw as Record<string, unknown>[]) {
    const role = typeof x?.role === "string" ? x.role.trim().slice(0, 80) : "";
    const date = typeof x?.date === "string" ? x.date.slice(0, 10) : "";
    if (!role || !DAY.test(date)) continue; // lines still being filled in are left out
    const days = Math.min(60, Math.max(1, Math.ceil(Number(x.days) || 1)));
    const people = Math.min(200, Math.max(1, Math.round(Number(x.people) || 1)));
    out.push({ role, date, days, people });
  }
  return out;
}

/** The capacity for each role on each day the lines need it (other places on this hire's own bookings aren't counted against it). */
export async function crewCapacity(lines: CapacityLine[], opts: { hireId?: number | null } = {}): Promise<CapacityRow[]> {
  // Needed: people for each role on each day
  const need = new Map<string, { role: string; date: string; needed: number }>();
  for (const l of lines) for (let i = 0; i < (l.days ?? 1); i++) {
    const date = addDays(l.date, i), k = `${l.role.toLowerCase()}|${date}`;
    const was = need.get(k);
    need.set(k, { role: was?.role ?? l.role, date, needed: (was?.needed ?? 0) + l.people });
  }
  if (!need.size) return [];
  const dates = [...new Set([...need.values()].map(n => n.date))].sort();
  const first = dates[0], last = dates[dates.length - 1];
  const span = { startDate: { lte: new Date(`${last}T00:00:00Z`) }, endDate: { gte: new Date(`${first}T00:00:00Z`) } };
  const [crew, busy, plans] = await Promise.all([
    prisma.crew.findMany({ where: { worksFor: { in: ["psg", "both"] } }, select: { id: true, name: true, discipline: true, skills: true, unavailable: { where: span, select: { startDate: true, endDate: true } } }, orderBy: { name: "asc" }, take: 2000 }),
    crewItems(null, first, last, null),
    // Other bookings over these days that still have places to fill
    prisma.crewPlan.findMany({ where: { isTemplate: false, status: { in: ["quote", "pencil", "confirmed"] }, ...(opts.hireId ? { OR: [{ hireId: null }, { hireId: { not: opts.hireId } }] } : {}) },
      select: { id: true, content: true, picks: { where: { status: { in: FILLS } }, select: { roleId: true, dayIds: true } } }, take: 1000 }),
  ]);
  // Places still to fill on other bookings, by role and date
  const wanted = new Map<string, number>();
  for (const p of plans) {
    const c = readPlan(p.content);
    for (const d of c.days) {
      if (!d.date || d.date < first || d.date > last) continue;
      for (const r of c.roles) {
        const count = c.cells[cellKey(r.id, d.id)]?.count ?? 0;
        if (!count) continue;
        const filled = p.picks.filter(k => k.roleId === r.id && readIds(k.dayIds).includes(d.id)).length;
        if (count > filled) { const k = `${r.role.toLowerCase()}|${d.date}`; wanted.set(k, (wanted.get(k) ?? 0) + count - filled); }
      }
    }
  }
  // People already on this hire (its crew jobs, or a booking started from it) aren't busy for it
  const own = new Set(opts.hireId ? [`h${opts.hireId}`, ...(await prisma.crewPlan.findMany({ where: { hireId: opts.hireId }, select: { id: true } })).map(p => `cp${p.id}`)] : []);
  const busyOn = (id: number, date: string) => (busy.get(id) ?? []).some(it => !own.has(it.group) && (it.days ? it.days.includes(date) : it.from <= date && date <= it.to));
  const rows: CapacityRow[] = [];
  for (const n of [...need.values()].sort((a, b) => a.date.localeCompare(b.date) || a.role.localeCompare(b.role))) {
    const doers = crew.filter(c => doesRole(n.role, c.discipline, readSkills(c.skills)));
    const free = doers.filter(c => !blockedDates([n.date], c.unavailable).length && !busyOn(c.id, n.date));
    // Other bookings' open places for the same role (matched the same loose way as the directory)
    let elsewhere = 0;
    for (const [k, v] of wanted) { const [role, date] = k.split("|"); if (date === n.date && doesRole(n.role, role, [])) elsewhere += v; }
    rows.push({ role: n.role, date: n.date, needed: n.needed, inDirectory: doers.length, free: free.length, wantedElsewhere: elsewhere,
      short: Math.max(0, n.needed - Math.max(0, free.length - elsewhere)), freeNames: free.slice(0, 40).map(c => c.name) });
  }
  return rows;
}
