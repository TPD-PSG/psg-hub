// Ask across live data (Dec 2026), server side: the read-only look-ups Ask can run, always as the
// person asking. Which shows they see follows the productions list (their teams unless they have all
// productions, and only their companies); budgets follow their hidden tabs (freelancers and clients
// never); who's booked is for PSG staff, as the resource planner is. Nothing here writes.
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { companyLimit } from "@/lib/companyScope";
import { parsePerms, hiddenSectionsFor, canAccess } from "@/lib/permissions";
import { buildBudgetReport } from "@/lib/budgetReport";
import { budgetWarnings } from "@/lib/budgetAlertsCore";
import { staffItems, crewItems } from "@/lib/plannerServer";
import { STAFF_WHERE } from "@/lib/leaveServer";
import { KEY_DATE_WORDS, addSource, dayRange, optInt, optText, toolsFor, type AskSource, type AskTool } from "./askDataCore.ts";
import { londonToday } from "@/lib/today";

export type AskViewer = { userId: number; role: string; hidden: Set<string>; shows: boolean; allProductions: boolean; limit: number[] | null };

const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const at = (s: string) => new Date(`${s}T00:00:00Z`);
const endOf = (s: string) => new Date(`${s}T23:59:59.999Z`);
const r2 = (n: number) => Math.round(n * 100) / 100;

export async function askViewer(): Promise<AskViewer | null> {
  const session = await auth();
  const u = session?.user as { id?: string; role?: string; permissions?: string | null } | undefined;
  if (!u?.id) return null;
  const role = u.role ?? "member";
  const userId = Number(u.id);
  return {
    userId, role,
    hidden: hiddenSectionsFor(role, u.permissions),
    // Only people who can open Productions in the Hub get show look-ups
    shows: canAccess(parsePerms(u.permissions), "productions", role),
    allProductions: role === "admin" || (role === "member" && parsePerms(u.permissions).allProductions),
    limit: role === "admin" ? null : await companyLimit(userId),
  };
}

/** The same rule as the productions list. */
export function showWhere(v: AskViewer, archived: boolean | null) {
  const where: Record<string, unknown> = {};
  if (archived !== null) where.archived = archived;
  if (!v.allProductions) where.team = { some: { userId: v.userId } };
  if (v.limit) where.entityId = { in: v.limit };
  return where;
}

async function canSeeShow(v: AskViewer, id: number) {
  return (await prisma.production.count({ where: { id, ...showWhere(v, null) } })) > 0;
}

type Out = { data: unknown; sources: AskSource[] };
const refuse = (error: string): Out => ({ data: { error }, sources: [] });

export async function findShows(v: AskViewer, input: Record<string, unknown>): Promise<Out> {
  const q = optText(input.query);
  const ps = await prisma.production.findMany({
    where: {
      ...showWhere(v, input.include_archived === true ? null : false),
      ...(q ? { OR: [{ name: { contains: q } }, { venue: { contains: q } }, { venueRef: { name: { contains: q } } }, { entity: { name: { contains: q } } }] } : {}),
    },
    orderBy: [{ startDate: "desc" }], take: 60,
    select: { id: true, name: true, type: true, venue: true, venueRef: { select: { name: true, city: true } }, startDate: true, endDate: true, status: true, internalStatus: true, archived: true, isTour: true, productionManager: true, entity: { select: { name: true, shortName: true } } },
  });
  return {
    data: ps.map(p => ({
      id: p.id, name: p.name, type: p.type, venue: p.venueRef ? [p.venueRef.name, p.venueRef.city].filter(Boolean).join(", ") : p.venue,
      tour: p.isTour, from: iso(p.startDate), to: iso(p.endDate), status: p.status, confirmed: p.internalStatus === "confirmed",
      archived: p.archived, company: p.entity?.shortName ?? p.entity?.name ?? null, pm: p.productionManager,
    })),
    sources: [{ label: "Productions", href: "/productions" }],
  };
}

const LINES_SELECT = {
  id: true, department: true, description: true, nominalCode: true, budgeted: true, notes: true,
  expenses: { select: { phase: true, description: true, estimated: true, committed: true, spent: true, supplier: true, poNumber: true, paymentDue: true, issuedForPayment: true, vatExempt: true, notes: true, isPSGExpense: true } },
} as const;
const MOVES_SELECT = { haulageCompany: true, fromLocation: true, toLocation: true, departureAt: true, cargo: true, estimatedCost: true, actualCost: true, rechargeable: true, budgetLineId: true } as const;

type BudgetRow = { budgetLines: { id: number; department: string; description: string; nominalCode: string | null; budgeted: number; notes: string | null; expenses: { phase: string; description: string; estimated: number; committed: number; spent: number; supplier: string | null; poNumber: string | null; paymentDue: Date | null; issuedForPayment: boolean; vatExempt: boolean; notes: string | null; isPSGExpense: boolean }[] }[];
  haulageMovements: { haulageCompany: string; fromLocation: string; toLocation: string; departureAt: Date; cargo: string | null; estimatedCost: number | null; actualCost: number | null; rechargeable: boolean; budgetLineId: number | null }[];
  tourStops: { stopNumber: number; contraEstimate: number | null; contraActual: number | null; venue: { name: string } }[] };

function report(p: BudgetRow) {
  return buildBudgetReport(
    p.budgetLines.map(l => ({ ...l, expenses: l.expenses.map(x => ({ ...x, paymentDue: x.paymentDue?.toISOString() ?? null })) })),
    p.haulageMovements.map(m => ({ ...m, departureAt: m.departureAt.toISOString() })),
    p.tourStops,
  );
}
const figs = (f: { allocation: number; pm: number; net: number; gross: number; variance: number }) =>
  ({ allocation: r2(f.allocation), pm_budget: r2(f.pm), net_cost: r2(f.net), gross_cost: r2(f.gross), variance: r2(f.variance) });

export async function budgets(v: AskViewer, input: Record<string, unknown>): Promise<Out> {
  if (!toolsFor(v).includes("budgets")) return refuse("This person can't see budgets.");
  const id = optInt(input.production_id);
  if (id) {
    if (!(await canSeeShow(v, id))) return refuse("No show with that id that this person can see.");
    const p = await prisma.production.findUnique({ where: { id }, select: { id: true, name: true, pmFee: true, budgetLines: { select: LINES_SELECT }, haulageMovements: { select: MOVES_SELECT }, tourStops: { select: { stopNumber: true, contraEstimate: true, contraActual: true, venue: { select: { name: true } } } } } });
    if (!p) return refuse("No such show.");
    const rep = report(p);
    const lines = rep.departments.flatMap(d => d.lines.map(l => ({ id: l.id, department: d.name, description: l.description, allocation: l.allocation, net: l.net })));
    return {
      data: {
        show: p.name, totals: figs(rep.totals),
        departments: rep.departments.map(d => ({
          name: d.name, ...figs(d),
          lines: d.lines.map(l => ({
            line: l.description, nominal: l.nominalCode, ...figs(l),
            spend_items: l.items.map(x => ({ what: x.description, supplier: x.supplier, po: x.poNumber, pm_budget: r2(x.estimated), net_cost: r2(x.committed), gross_cost: r2(x.spent), payment_due: x.paymentDue?.slice(0, 10) ?? null, issued_for_payment: x.issuedForPayment })),
            psg_expenses: l.psgItems.length ? r2(l.psgItems.reduce((s, x) => s + x.committed, 0)) : undefined,
          })),
        })),
        unlinked_haulage_net: r2(rep.unlinkedHaulage.net), venue_contra_net: r2(rep.contra.net),
        warnings: budgetWarnings(lines, rep.totals).map(w => ({ what: w.label, net_cost: r2(w.net), allocation: r2(w.allocation), state: w.level === 100 ? "over" : "nearly spent (90%+)" })),
      },
      sources: [{ label: `${p.name}: budget`, href: `/productions/${p.id}?section=budget` }],
    };
  }
  const ps = await prisma.production.findMany({
    where: { ...showWhere(v, false), budgetLines: { some: {} } }, orderBy: { startDate: "desc" }, take: 40,
    select: { id: true, name: true, status: true, budgetLines: { select: LINES_SELECT }, haulageMovements: { select: MOVES_SELECT }, tourStops: { select: { stopNumber: true, contraEstimate: true, contraActual: true, venue: { select: { name: true } } } } },
  });
  const sources: AskSource[] = [];
  const rows = ps.map(p => {
    const rep = report(p);
    const ws = budgetWarnings(rep.departments.flatMap(d => d.lines.map(l => ({ id: l.id, department: d.name, description: l.description, allocation: l.allocation, net: l.net }))), rep.totals);
    if (ws.length) addSource(sources, { label: `${p.name}: budget`, href: `/productions/${p.id}?section=budget` });
    return { id: p.id, show: p.name, status: p.status, ...figs(rep.totals), lines_over: ws.filter(w => w.lineId && w.level === 100).length, lines_nearly_spent: ws.filter(w => w.lineId && w.level === 90).length, whole_budget: ws.find(w => w.lineId === null)?.level === 100 ? "over" : ws.find(w => w.lineId === null) ? "nearly spent" : "fine" };
  });
  if (!sources.length) sources.push({ label: "Productions", href: "/productions" });
  return { data: rows, sources };
}

export async function schedule(v: AskViewer, input: Record<string, unknown>, today: string): Promise<Out> {
  const { from, to } = dayRange(input, today);
  const id = optInt(input.production_id);
  if (id && !(await canSeeShow(v, id))) return refuse("No show with that id that this person can see.");
  const shows = id ? { productionId: id } : { production: showWhere(v, false) };
  // Hidden Schedule tab: no events or key dates; hidden Tour tab: no tour stops (as the show page)
  const seeSchedule = !v.hidden.has("schedule"), seeTour = !v.hidden.has("tour");
  const none = { id: -1 };
  const [runs, keyDates, stops, events] = await Promise.all([
    prisma.production.findMany({ where: { ...(id ? { id } : showWhere(v, false)), startDate: { lte: endOf(to) }, OR: [{ endDate: { gte: at(from) } }, { endDate: null, startDate: { gte: at(from) } }] }, select: { id: true, name: true, startDate: true, endDate: true, status: true }, take: 100 }),
    prisma.productionKeyDate.findMany({ where: { ...(seeSchedule ? shows : none), startDate: { lte: endOf(to) }, OR: [{ endDate: { gte: at(from) } }, { endDate: null, startDate: { gte: at(from) } }] }, select: { type: true, label: true, startDate: true, endDate: true, production: { select: { id: true, name: true } } }, take: 300 }),
    prisma.tourStop.findMany({ where: { ...(seeTour ? shows : none), OR: [{ loadInDate: { gte: at(from), lte: endOf(to) } }, { startDate: { lte: endOf(to) }, endDate: { gte: at(from) } }, { performanceStart: { lte: endOf(to) }, performanceEnd: { gte: at(from) } }] }, select: { stopNumber: true, loadInDate: true, startDate: true, endDate: true, performanceStart: true, performanceEnd: true, venue: { select: { name: true, city: true } }, production: { select: { id: true, name: true } } }, take: 200 }),
    prisma.event.findMany({ where: { ...(seeSchedule ? shows : none), startAt: { lte: endOf(to) }, endAt: { gte: at(from) } }, orderBy: { startAt: "asc" }, select: { title: true, type: true, startAt: true, endAt: true, location: true, production: { select: { id: true, name: true } } }, take: 300 }),
  ]);
  const items: { date: string; until: string | null; show: string; what: string; where?: string | null; time?: string }[] = [];
  const sources: AskSource[] = [];
  const src = (p: { id: number; name: string }) => addSource(sources, { label: `${p.name}: schedule`, href: `/productions/${p.id}?section=schedule` });
  for (const p of runs) { items.push({ date: iso(p.startDate)!, until: iso(p.endDate), show: p.name, what: `The show's dates (${p.status})` }); src(p); }
  for (const k of keyDates) { items.push({ date: iso(k.startDate)!, until: iso(k.endDate), show: k.production.name, what: k.label || KEY_DATE_WORDS[k.type] || k.type }); src(k.production); }
  for (const s of stops) {
    const where = [s.venue.name, s.venue.city].filter(Boolean).join(", ");
    if (s.loadInDate) items.push({ date: iso(s.loadInDate)!, until: null, show: s.production.name, what: `Tour stop ${s.stopNumber}: load-in`, where });
    if (s.performanceStart) items.push({ date: iso(s.performanceStart)!, until: iso(s.performanceEnd), show: s.production.name, what: `Tour stop ${s.stopNumber}: performances`, where });
    else if (s.startDate) items.push({ date: iso(s.startDate)!, until: iso(s.endDate), show: s.production.name, what: `Tour stop ${s.stopNumber}`, where });
    addSource(sources, { label: `${s.production.name}: tour`, href: `/productions/${s.production.id}?section=tour` });
  }
  for (const e of events) {
    items.push({ date: iso(e.startAt)!, until: iso(e.endAt) !== iso(e.startAt) ? iso(e.endAt) : null, time: `${e.startAt.toISOString().slice(11, 16)}–${e.endAt.toISOString().slice(11, 16)} UTC`, show: e.production.name, what: `${e.title} (${e.type})`, where: e.location });
    src(e.production);
  }
  items.sort((a, b) => a.date.localeCompare(b.date));
  if (!sources.length) sources.push({ label: "Calendar", href: `/calendar` });
  return { data: { from, to, items: items.slice(0, 400) }, sources };
}

export async function whoIsBooked(v: AskViewer, input: Record<string, unknown>, today: string): Promise<Out> {
  if (!toolsFor(v).includes("who_is_booked")) return refuse("Only PSG staff can see who's booked.");
  const { from, to } = dayRange(input, today, 14, 92);
  const name = optText(input.name, 60)?.toLowerCase() ?? null;
  const [people, staff, crew] = await Promise.all([
    prisma.user.findMany({ where: STAFF_WHERE, select: { id: true, name: true } }),
    staffItems(null, from, to, v.limit),
    crewItems(null, from, to, v.limit),
  ]);
  const crewPeople = crew.size ? await prisma.crew.findMany({ where: { id: { in: [...crew.keys()] } }, select: { id: true, name: true, discipline: true } }) : [];
  const show = (items: { kind: string; label: string; sub?: string | null; from: string; to: string; pending?: boolean }[]) =>
    items.map(i => ({ what: i.kind === "leave" ? `Off: ${i.label}${i.pending ? " (waiting for approval)" : ""}` : `${i.label}${i.sub ? ` (${i.sub})` : ""}`, kind: i.kind, from: i.from, to: i.to }));
  const match = (n: string | null) => !name || (n ?? "").toLowerCase().includes(name);
  return {
    data: {
      from, to,
      staff: people.filter(p => match(p.name)).map(p => ({ name: p.name, booked: show(staff.get(p.id) ?? []) })).filter(p => name || p.booked.length),
      freelance_crew: crewPeople.filter(c => match(c.name)).map(c => ({ name: c.name, discipline: c.discipline, booked: show(crew.get(c.id) ?? []) })),
    },
    sources: [{ label: `Resource planner from ${from}`, href: `/planner?from=${from}` }],
  };
}

/** Run one look-up for Ask. Unknown or refused look-ups come back as an error Claude can explain. */
export async function runAskTool(v: AskViewer, name: string, input: unknown, today = londonToday()): Promise<Out> {
  const args = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  if (!toolsFor(v).includes(name as AskTool)) return refuse(`The ${name} look-up isn't available to this person.`);
  switch (name as AskTool) {
    case "find_shows": return findShows(v, args);
    case "budgets": return budgets(v, args);
    case "schedule": return schedule(v, args, today);
    case "who_is_booked": return whoIsBooked(v, args, today);
  }
}
