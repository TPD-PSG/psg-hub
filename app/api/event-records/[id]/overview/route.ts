// Events stage 1.2 (19 Dec 2026): what the Overview adds to the event itself — the days from build to de-rig,
// crew and stock clashes with productions and rentals (warn, never block), and the site documents.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEvent } from "@/lib/events";
import { eventDays, roleSees } from "@/lib/eventsCore";
import { eventsRules } from "@/lib/eventSettings";
import { crewItems, staffItems } from "@/lib/plannerServer";
import { clashesWith, type PlanItem, type Clash } from "@/lib/planner";
import { ownedFor, hiresAround } from "@/lib/rentalAccess";
import { shortages } from "@/lib/rentals";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const got = await requireEvent(id);
  if ("error" in got) return got.error;
  const e = got.event, p = e.production, pid = p.id;
  const days = eventDays(p.startDate, e.liveStart, e.liveEnd, p.endDate);
  const crewClashes: { name: string; clashes: Clash[] }[] = [];
  const stockClashes: { hire: string; product: string; short: number }[] = [];
  // Crew (not for the crew role: they see the on-the-day view only)
  if (days.length && got.v.eventsRole !== "crew") {
    const from = days[0].day, to = days[days.length - 1].day;
    const ours: PlanItem = { id: "event", kind: "show", label: p.name, from, to, group: `p${pid}` };
    const [pcs, plans, staff] = await Promise.all([
      prisma.productionCrew.findMany({ where: { productionId: pid }, select: { crewId: true, crew: { select: { name: true } } } }),
      prisma.crewPlan.findMany({ where: { productionId: pid, isTemplate: false, status: { not: "cancelled" } }, select: { id: true, picks: { where: { status: { notIn: ["declined", "released"] } }, select: { crewId: true, userId: true, crew: { select: { name: true } }, user: { select: { name: true } } } } } }),
      prisma.staffAssignment.findMany({ where: { productionId: pid }, select: { userId: true, user: { select: { name: true } } } }),
    ]);
    const ourGroups = new Set([`p${pid}`, ...plans.map(pl => `cp${pl.id}`)]);
    const crew = new Map<number, string>(), people = new Map<number, string>();
    for (const c of pcs) crew.set(c.crewId, c.crew.name);
    for (const pl of plans) for (const k of pl.picks) { if (k.crewId && k.crew) crew.set(k.crewId, k.crew.name); if (k.userId && k.user) people.set(k.userId, k.user.name); }
    for (const s of staff) people.set(s.userId, s.user.name);
    const [ci, si] = await Promise.all([
      crew.size ? crewItems([...crew.keys()], from, to, null) : new Map<number, PlanItem[]>(),
      people.size ? staffItems([...people.keys()], from, to, null) : new Map<number, PlanItem[]>(),
    ]);
    const check = (names: Map<number, string>, items: Map<number, PlanItem[]>) => {
      for (const [k, name] of names) {
        const c = clashesWith(ours, (items.get(k) ?? []).filter(it => !ourGroups.has(it.group)));
        if (c.length) crewClashes.push({ name, clashes: c });
      }
    };
    check(crew, ci); check(people, si);
  }
  // Stock: kit on this event's hires that other hires already hold on the same days
  if (got.v.eventsRole !== "crew") {
    const hires = await prisma.rentalHire.findMany({ where: { productionId: pid, status: { in: ["quote", "confirmed", "out"] } }, select: { id: true, number: true, entityId: true, outDate: true, returnDate: true } });
    for (const h of hires) {
      const [owned, around] = await Promise.all([ownedFor(h.entityId), hiresAround(h.entityId, h.outDate, h.returnDate)]);
      const mine = around.find(x => x.id === h.id);
      if (!mine) continue;
      const short = shortages({ id: h.id, outDate: h.outDate, returnDate: h.returnDate, lines: mine.lines }, owned, around.filter(x => x.id !== h.id));
      if (!short.length) continue;
      const names = await prisma.rentalProduct.findMany({ where: { id: { in: short.map(s => s.productId) } }, select: { id: true, name: true } });
      for (const s of short) stockClashes.push({ hire: h.number, product: names.find(n => n.id === s.productId)?.name ?? "kit", short: s.short });
    }
  }
  // Site plans and drawings: the documents in a folder whose name says site, plan, CAD or drawing
  const docs = roleSees(got.v.eventsRole, "documents", await eventsRules())
    ? await prisma.productionDocument.findMany({ where: { productionId: pid }, select: { id: true, name: true, folder: true, updatedAt: true }, orderBy: { updatedAt: "desc" }, take: 40 })
    : [];
  const site = docs.filter(d => /site|plan|cad|drawing|map/i.test(`${d.folder} ${d.name}`)).slice(0, 6);
  return NextResponse.json({ days, crewClashes, stockClashes, siteDocs: site });
}
