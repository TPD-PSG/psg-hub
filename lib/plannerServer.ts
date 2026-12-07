// The resource planner on the server (resource planning, Dec 2026): what each PSG staff member and
// each freelancer in the crew directory is down for between two days, as planner items. Used by the
// planner page and by the clash warnings. Staff: their show assignments and their leave. Crew: the
// shows they're crewed on and the crew jobs they're booked on (hires and productions).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseRun } from "@/lib/crewRun";
import { LEAVE_KIND, type LeaveKind } from "@/lib/leave";
import { clashesWith, clashSentence, type PlanItem } from "@/lib/planner";
import { readPlan } from "@/lib/crewPlanCore";
import { BUSY, datesOf, readIds } from "@/lib/crewPickCore";

const iso = (d: Date) => d.toISOString().slice(0, 10);
const at = (s: string) => new Date(`${s}T00:00:00Z`);
/** A run of days' dates, or null when it has none. */
const runDates = (raw: string | null) => { const r = parseRun(raw)?.map(d => d.date).filter((d): d is string => !!d); return r?.length ? r : null; };
const inRange = (days: string[] | null, from: string, to: string) => !days || days.some(d => d >= from && d <= to);

/** Which companies' work this viewer may see (null = all). */
type Scope = number[] | null;
const prodScope = (limit: Scope) => (limit ? { production: { entityId: { in: limit } } } : {});

/**
 * Crew bookings (Replacing TeamTrack, stage 2b): people pencilled or booked on a crew booking, on its
 * days. Bookings of companies the viewer can't see still count for clashes elsewhere (limit null).
 */
async function planPickItems(key: "crewId" | "userId", ids: number[] | null, from: string, to: string, limit: Scope) {
  const picks = await prisma.crewPlanPick.findMany({
    where: { status: { in: BUSY }, [key]: ids ? { in: ids } : { not: null }, plan: { isTemplate: false, status: { not: "cancelled" }, ...(limit ? { OR: [{ entityId: null }, { entityId: { in: limit } }] } : {}) } },
    select: { id: true, crewId: true, userId: true, roleId: true, dayIds: true, status: true, plan: { select: { id: true, name: true, content: true } } },
  });
  const out: { who: number; item: PlanItem }[] = [];
  for (const k of picks) {
    const content = readPlan(k.plan.content);
    const days = datesOf(content, readIds(k.dayIds)).sort().filter(d => d >= from && d <= to);
    if (!days.length) continue;
    const role = content.roles.find(r => r.id === k.roleId)?.role ?? null;
    out.push({ who: (key === "crewId" ? k.crewId : k.userId)!, item: { id: `cpk${k.id}`, kind: "crew", label: k.plan.name, sub: [role, k.status === "pencil" ? "pencil" : null].filter(Boolean).join(" · ") || null,
      href: `/crew/bookings/${k.plan.id}`, from: days[0], to: days[days.length - 1], days, group: `cp${k.plan.id}`, pending: k.status === "pencil" } });
  }
  return out;
}

/** Staff: show assignments and leave (leave of anyone; its note stays private). */
export async function staffItems(userIds: number[] | null, from: string, to: string, limit: Scope, opts: { exceptAssignment?: number } = {}) {
  const who = userIds ? { userId: { in: userIds } } : {};
  const [assign, leave] = await Promise.all([
    prisma.staffAssignment.findMany({ where: { ...who, ...prodScope(limit), startDate: { lte: at(to) }, endDate: { gte: at(from) }, ...(opts.exceptAssignment ? { id: { not: opts.exceptAssignment } } : {}) },
      select: { id: true, userId: true, startDate: true, endDate: true, activityType: true, production: { select: { id: true, name: true, color: true } }, tourStop: { select: { venue: { select: { name: true } } } } } }),
    prisma.leaveRequest.findMany({ where: { ...who, status: { in: ["approved", "pending"] }, startDate: { lte: at(to) }, endDate: { gte: at(from) } },
      select: { id: true, userId: true, kind: true, status: true, startDate: true, endDate: true, startHalf: true, endHalf: true } }),
  ]);
  const out = new Map<number, PlanItem[]>();
  const add = (k: number, it: PlanItem) => { const l = out.get(k) ?? []; l.push(it); out.set(k, l); };
  for (const it of await planPickItems("userId", userIds, from, to, limit)) add(it.who, it.item);
  for (const a of assign) add(a.userId, { id: `sa${a.id}`, kind: "show", label: a.production.name, sub: [a.activityType, a.tourStop?.venue.name].filter(Boolean).join(" · ") || null,
    href: `/productions/${a.production.id}?section=schedule`, from: iso(a.startDate), to: iso(a.endDate), group: `p${a.production.id}`, color: a.production.color });
  for (const l of leave) add(l.userId, { id: `lv${l.id}`, kind: "leave", label: LEAVE_KIND[l.kind as LeaveKind] ?? "Leave", sub: [l.startHalf ? "from midday" : null, l.endHalf ? "to midday" : null].filter(Boolean).join(", ") || null,
    href: "/leave", from: iso(l.startDate), to: iso(l.endDate), group: `lv${l.id}`, pending: l.status === "pending" });
  return out;
}

/** Crew: shows they're crewed on (with dates or a run of days) and crew jobs they're booked on. */
export async function crewItems(crewIds: number[] | null, from: string, to: string, limit: Scope, opts: { exceptOffer?: number; exceptProductionCrew?: number } = {}) {
  const who = crewIds ? { crewId: { in: crewIds } } : {};
  const [pcs, offers] = await Promise.all([
    prisma.productionCrew.findMany({ where: { ...who, ...prodScope(limit), startDate: { not: null, lte: at(to) }, endDate: { not: null, gte: at(from) }, crewOffer: null, ...(opts.exceptProductionCrew ? { id: { not: opts.exceptProductionCrew } } : {}) },
      select: { id: true, crewId: true, role: true, startDate: true, endDate: true, runDays: true, production: { select: { id: true, name: true, color: true } } } }),
    prisma.crewOffer.findMany({ where: { ...who, status: "booked", ...(opts.exceptOffer ? { id: { not: opts.exceptOffer } } : {}),
      job: { date: { lte: at(to) }, ...(limit ? { OR: [{ hireId: null, production: { entityId: { in: limit } } }, { hire: { entityId: { in: limit } } }] } : {}) } },
      select: { id: true, crewId: true, job: { select: { id: true, role: true, date: true, runDays: true, hire: { select: { id: true, number: true, title: true, entity: { select: { slug: true } } } }, production: { select: { id: true, name: true, color: true } } } } } }),
  ]);
  const out = new Map<number, PlanItem[]>();
  const add = (k: number, it: PlanItem) => { if (!inRange(it.days ?? null, from, to) || it.to < from) return; const l = out.get(k) ?? []; l.push(it); out.set(k, l); };
  for (const it of await planPickItems("crewId", crewIds, from, to, limit)) add(it.who, it.item);
  for (const p of pcs) {
    const days = runDates(p.runDays);
    add(p.crewId, { id: `pc${p.id}`, kind: "show", label: p.production.name, sub: p.role, href: `/productions/${p.production.id}?section=crew`,
      from: days ? days[0] : iso(p.startDate!), to: days ? days[days.length - 1] : iso(p.endDate!), days, group: `p${p.production.id}`, color: p.production.color });
  }
  for (const o of offers) {
    const j = o.job, days = runDates(j.runDays) ?? [iso(j.date)];
    const h = j.hire;
    add(o.crewId, { id: `co${o.id}`, kind: h ? "hire" : "crew", label: h ? `${h.number} ${h.title}` : j.production?.name ?? "Crew job", sub: j.role,
      href: h ? (h.entity.slug ? `/spaces/${h.entity.slug}/hires?hire=${h.id}` : null) : j.production ? `/productions/${j.production.id}?section=crew` : null,
      from: days[0], to: days[days.length - 1], days, group: h ? `h${h.id}` : j.production ? `p${j.production.id}` : `j${j.id}`, color: h ? null : j.production?.color });
  }
  return out;
}

/**
 * Clash warnings: what a booking would clash with, for a staff member or a freelancer. Every
 * company's work counts here (a clash is a clash), but only the labels are shown.
 */
export async function clashCheck(who: { userId?: number; crewId?: number }, candidate: PlanItem, except: { exceptAssignment?: number; exceptOffer?: number; exceptProductionCrew?: number } = {}) {
  const span = candidate.days?.length ? [...candidate.days].sort() : null;
  const from = span ? span[0] : candidate.from, to = span ? span[span.length - 1] : candidate.to;
  const items = who.userId ? (await staffItems([who.userId], from, to, null, except)).get(who.userId) ?? []
    : who.crewId ? (await crewItems([who.crewId], from, to, null, except)).get(who.crewId) ?? [] : [];
  return clashesWith(candidate, items);
}

/**
 * Warn-then-carry-on (resource planning answer): a 409 with the clashes unless the request says
 * confirmClash, or null to go ahead. Used by staff assignments, crew bookings and show crew.
 */
export async function clashGate(body: { confirmClash?: unknown }, name: string, who: { userId?: number; crewId?: number }, candidate: PlanItem, except: Parameters<typeof clashCheck>[2] = {}) {
  if (body.confirmClash === true) return null;
  const clashes = await clashCheck(who, candidate, except);
  if (!clashes.length) return null;
  return NextResponse.json({ clash: true, clashes, error: `${clashSentence(name, clashes)} Book anyway?` }, { status: 409 });
}

/** The clash gate for a staff assignment body ({userId, productionId, startDate, endDate}). */
export async function staffClash(body: Record<string, unknown>, exceptAssignment?: number) {
  const userId = Number(body.userId), productionId = Number(body.productionId);
  const from = String(body.startDate ?? "").slice(0, 10), to = String(body.endDate ?? "").slice(0, 10);
  if (!userId || !productionId || !/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) return null;
  const [user, prod] = await Promise.all([prisma.user.findUnique({ where: { id: userId }, select: { name: true } }), prisma.production.findUnique({ where: { id: productionId }, select: { name: true } })]);
  if (!user || !prod) return null;
  return clashGate(body, user.name, { userId }, { id: "new", kind: "show", label: prod.name, from, to, group: `p${productionId}` }, { exceptAssignment });
}

/** The clash gate for a freelancer put on a show's crew (dates, or the run of days it already has). */
export async function productionCrewClash(body: Record<string, unknown>, crewId: number, productionId: number, exceptProductionCrew?: number, runDays?: string | null) {
  const days = runDates(runDays ?? null);
  const from = days ? days[0] : String(body.startDate ?? "").slice(0, 10), to = days ? days[days.length - 1] : String(body.endDate ?? "").slice(0, 10);
  if (!crewId || !/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) return null;
  const [crew, prod] = await Promise.all([prisma.crew.findUnique({ where: { id: crewId }, select: { name: true } }), prisma.production.findUnique({ where: { id: productionId }, select: { name: true } })]);
  if (!crew || !prod) return null;
  return clashGate(body, crew.name, { crewId }, { id: "new", kind: "show", label: prod.name, from, to, days, group: `p${productionId}` }, { exceptProductionCrew });
}

/** The clash gate for booking someone on a crew job (a hire's or a production's). */
export async function offerClash(body: Record<string, unknown>, o: { id: number; crewId: number; crew: { name: string }; job: { id: number; date: Date; runDays: string | null; role: string; hireId: number | null; productionId: number | null; hire: { number: string; title: string } | null; production: { name: string } | null } }) {
  const j = o.job, days = runDates(j.runDays) ?? [iso(j.date)];
  const group = j.hireId ? `h${j.hireId}` : j.productionId ? `p${j.productionId}` : `j${j.id}`;
  return clashGate(body, o.crew.name, { crewId: o.crewId }, { id: "new", kind: j.hireId ? "hire" : "crew", label: j.hire ? `${j.hire.number} ${j.hire.title}` : j.production?.name ?? j.role, from: days[0], to: days[days.length - 1], days, group }, { exceptOffer: o.id });
}
