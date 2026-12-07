// Replacing TeamTrack, stage 2c (7 Dec 2026): the crew grid on the server. Everyone in the crew
// directory (and staff picked on a crew booking) across some weeks: their crew bookings by status,
// other work (shows, hires, crew jobs), leave and can't-work days. Work for a company the viewer
// can't see still shows, as "Busy", with no name or link (it still clashes).
import { prisma } from "@/lib/prisma";
import { myCompanyLimit, inScope } from "@/lib/companyScope";
import { crewItems, staffItems } from "@/lib/plannerServer";
import { readPlan } from "@/lib/crewPlanCore";
import { FILLS, datesOf, readIds } from "@/lib/crewPickCore";
import { gridDays, span, type GridEntry, type GridPerson } from "@/lib/crewGridCore";
import type { PlanItem } from "@/lib/planner";

const at = (s: string) => new Date(`${s}T00:00:00Z`);
const day = (d: Date) => d.toISOString().slice(0, 10);

export async function crewGrid(fromRaw: string, weeks: number) {
  const days = gridDays(fromRaw, weeks);
  const from = days[0], to = days[days.length - 1];
  const limit = await myCompanyLimit();
  const [picks, crew, cAll, cSeen, sAll, sSeen, off] = await Promise.all([
    prisma.crewPlanPick.findMany({
      where: { status: { in: FILLS }, plan: { isTemplate: false, status: { not: "cancelled" } } },
      select: {
        id: true, crewId: true, userId: true, roleId: true, dayIds: true, status: true,
        user: { select: { id: true, name: true, email: true } },
        plan: { select: { id: true, name: true, content: true, entityId: true, production: { select: { entityId: true } }, hire: { select: { entityId: true } }, job: { select: { entityId: true } } } },
      },
    }),
    prisma.crew.findMany({ where: { worksFor: { in: ["psg", "both"] } }, select: { id: true, name: true, workerType: true, discipline: true }, orderBy: { name: "asc" }, take: 2000 }),
    crewItems(null, from, to, null), crewItems(null, from, to, limit),
    staffItems(null, from, to, null), staffItems(null, from, to, limit),
    prisma.crewUnavailable.findMany({ where: { startDate: { lte: at(to) }, endDate: { gte: at(from) } }, select: { crewId: true, startDate: true, endDate: true } }),
  ]);

  const people = new Map<string, GridPerson>();
  for (const c of crew) people.set(`c${c.id}`, { key: `c${c.id}`, id: c.id, kind: "crew", name: c.name, type: c.workerType === "crew" ? "crew" : "freelancer", discipline: c.discipline, entries: [] });
  const add = (key: string, e: GridEntry) => { const p = people.get(key); if (p && e.days.length) p.entries.push(e); };

  // Crew bookings, by status
  for (const k of picks) {
    const content = readPlan(k.plan.content);
    const dates = datesOf(content, readIds(k.dayIds)).filter(d => d >= from && d <= to).sort();
    if (!dates.length) continue;
    const key = k.crewId ? `c${k.crewId}` : `s${k.userId}`;
    if (!k.crewId && k.user && !people.has(key)) people.set(key, { key, id: k.user.id, kind: "staff", name: k.user.name ?? k.user.email, type: "staff", discipline: "Staff", entries: [] });
    const pl = k.plan, seen = inScope(limit, pl.entityId ?? pl.hire?.entityId ?? pl.job?.entityId ?? pl.production?.entityId ?? null);
    add(key, { kind: "booking", label: seen ? k.plan.name : "Busy", sub: seen ? content.roles.find(r => r.id === k.roleId)?.role ?? null : null, href: seen ? `/crew/bookings/${k.plan.id}` : null, status: k.status, group: `cp${k.plan.id}`, days: dates });
  }

  // Other work and leave (crew bookings already above)
  const other = (all: Map<number, PlanItem[]>, seen: Map<number, PlanItem[]>, prefix: string) => {
    for (const [id, items] of all) {
      const ids = new Set((seen.get(id) ?? []).map(i => i.id));
      for (const it of items) {
        if (it.group.startsWith("cp")) continue;
        const dates = (it.days ?? span(it.from, it.to)).filter(d => d >= from && d <= to);
        const shown = ids.has(it.id) || it.kind === "leave";
        add(`${prefix}${id}`, { kind: it.kind === "leave" ? "leave" : "work", label: shown ? it.label : "Busy", sub: shown ? it.sub ?? null : null, href: shown ? it.href ?? null : null, group: it.group, days: dates, pending: it.pending });
      }
    }
  };
  other(cAll, cSeen, "c");
  other(sAll, sSeen, "s");
  for (const o of off) add(`c${o.crewId}`, { kind: "off", label: "Not available", group: `off${o.crewId}`, days: span(day(o.startDate), day(o.endDate)).filter(d => d >= from && d <= to) });

  return { days, people: [...people.values()] };
}
