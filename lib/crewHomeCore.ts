// Crewing in the Rentals & Crew space (7 Dec 2026): the crewing home's to-dos, worked out from the
// crew bookings coming up. Places still to fill, people told who haven't answered, confirmed people
// whose info pack hasn't gone (job starting within two weeks), and who's working this week.
import { readPlan } from "./crewPlanCore.ts";
import { BUSY, datesOf, places, readIds, type PickStatus } from "./crewPickCore.ts";
import type { GridPerson } from "./crewGridCore.ts";

export const PACK_DUE_DAYS = 14;
const DAY = 86_400_000;
const plus = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

export type HomePick = { id: number; name: string; roleId: string; status: string; dayIds: string; toldAt: Date | string | null; answer: string | null };
export type HomePlan = { id: number; name: string; status: string; content: string; picks: HomePick[] };

export type ToDo = {
  open: { planId: number; name: string; first: string | null; open: number }[];
  waiting: { planId: number; plan: string; pickId: number; name: string; status: string; toldAt: string | null }[];
  packs: { planId: number; plan: string; first: string | null; people: string[] }[];
};

/** A booking's first and last dates (null when it has none yet). */
export function planSpan(content: string) {
  const c = readPlan(content);
  const ds = c.days.map(d => d.date).filter((x): x is string => !!x).sort();
  return { first: ds[0] ?? null, last: ds[ds.length - 1] ?? null };
}

/** Bookings still to come (or still on): not cancelled, last day today or later, or no dates yet. */
export const upcoming = (p: HomePlan, today: string) => p.status !== "cancelled" && (planSpan(p.content).last ?? "9999") >= today;

export function crewToDo(plans: HomePlan[], today: string): ToDo {
  const out: ToDo = { open: [], waiting: [], packs: [] };
  const soon = plus(today, PACK_DUE_DAYS);
  const live = plans.filter(p => upcoming(p, today)).sort((a, b) => (planSpan(a.content).first ?? "9999").localeCompare(planSpan(b.content).first ?? "9999") || a.id - b.id);
  for (const p of live) {
    const c = readPlan(p.content);
    const { first } = planSpan(p.content);
    const picks = p.picks.map(k => ({ ...k, ids: readIds(k.dayIds) }));
    const gone = new Set(c.days.filter(d => d.date && d.date < today).map(d => d.id)); // days already past
    const n = places(c, picks.map(k => ({ id: k.id, roleId: k.roleId, dayIds: k.ids, status: k.status }))).filter(x => !gone.has(x.dayId)).reduce((a, x) => a + x.open, 0);
    if (n > 0) out.open.push({ planId: p.id, name: p.name, first, open: n });
    for (const k of picks) {
      // Only their days still to come count
      const still = datesOf(c, k.ids).some(d => d >= today) || !datesOf(c, k.ids).length;
      if (!still) continue;
      if ((k.status === "pencil" || k.status === "confirmed") && k.toldAt && !k.answer)
        out.waiting.push({ planId: p.id, plan: p.name, pickId: k.id, name: k.name, status: k.status, toldAt: k.toldAt instanceof Date ? k.toldAt.toISOString() : k.toldAt });
    }
    const due = picks.filter(k => k.status === "confirmed").map(k => k.name);
    if (due.length && first && first <= soon) out.packs.push({ planId: p.id, plan: p.name, first, people: due.sort((a, b) => a.localeCompare(b)) });
  }
  return out;
}

/** Who's on a crew booking (pencilled onwards) on the days given, with what and when. */
export function workingOn(people: GridPerson[], days: string[]) {
  const set = new Set(days);
  return people.flatMap(p => {
    const jobs = p.entries.filter(e => e.kind === "booking" && BUSY.includes(e.status as PickStatus) && e.days.some(d => set.has(d)))
      .map(e => ({ label: e.label, sub: e.sub ?? null, href: e.href ?? null, status: e.status ?? "", days: e.days.filter(d => set.has(d)) }));
    return jobs.length ? [{ name: p.name, type: p.type, jobs }] : [];
  }).sort((a, b) => a.jobs[0].days[0].localeCompare(b.jobs[0].days[0]) || a.name.localeCompare(b.name));
}
