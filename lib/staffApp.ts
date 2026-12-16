// Phone apps stage 5 (9 Dec 2026): PMs and the office, every day, in the PSG Hub app. What's waiting on the
// signed-in person (to approve, to confirm, to fill), their crew bookings, their week and their tasks.
// Approving, querying and confirming go through the Hub's own routes, with the same checks as the website;
// this only gathers the lists. Each list is shown only to people who can act on it.
import { prisma } from "@/lib/prisma";
import { repeatIfDone } from "@/lib/taskRepeat";
import { auth } from "@/auth";
import type { Prisma } from "@prisma/client";
import { canAccess, financeLevel, parsePerms } from "@/lib/permissions";
import { canApprovePOs, poTotal } from "@/lib/purchaseOrders";
import { spacesFor } from "@/lib/spaces";
import { canDecide, summaries } from "@/lib/leaveServer";
import { LEAVE_KIND, BANK_HOLIDAYS, leaveWhen, type LeaveKind } from "@/lib/leave";
import { ukDay } from "@/lib/dateRules";
import { planTimes } from "@/lib/crewTimes";
import { staffItems } from "@/lib/plannerServer";
import { notify } from "@/lib/clientPortal";
import { readPlan } from "@/lib/crewPlanCore";
import { BUSY, FILLS, datesOf, places, readIds, type PickStatus } from "@/lib/crewPickCore";
import { addDays, dueWords, needLine, weekDays, NEED_ORDER, type Need } from "@/lib/staffAppCore";
import { moreApprovals } from "@/lib/staffApprove";

export type Viewer = {
  id: number; role: string; name: string | null;
  invoices: boolean; pos: boolean; crewExpenses: boolean; expenses: boolean; crew: boolean; tasks: boolean;
};

/** The signed-in PSG staff member and what they can act on (null for anyone else). */
export async function staffViewer(): Promise<Viewer | null> {
  const session = await auth();
  const u = session?.user as { id?: string; role?: string; permissions?: string | null; name?: string | null } | undefined;
  const id = Number(u?.id), role = u?.role ?? "";
  if (!id || (role !== "admin" && role !== "member")) return null;
  const perms = parsePerms(u?.permissions ?? null);
  const finance = role === "admin" || canAccess(perms, "finance", role);
  // Crew expenses: Crewing (a Rentals & Crew space) or Finance, as on the website (lib/crewExpenseStaff.ts)
  const crewExpenses = finance || (await spacesFor({ id, role })).some(s => s.kind === "rentals");
  return {
    id, role, name: u?.name ?? null,
    invoices: true, // any PSG staff can be a budget owner
    pos: canApprovePOs({ role, permissions: u?.permissions ?? null }),
    crewExpenses,
    expenses: financeLevel(role, u?.permissions ?? null) === "full",
    crew: role === "admin" || canAccess(perms, "crew", role),
    tasks: role === "admin" || canAccess(perms, "tasks", role) || canAccess(perms, "productions", role),
  };
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Supplier invoices waiting on me as their budget owner (or, for Finance, with nobody named). */
async function invoiceWhere(v: Viewer): Promise<Prisma.CompanyInvoiceWhereInput> {
  const teams = (await prisma.productionTeam.findMany({ where: { userId: v.id }, select: { productionId: true } })).map(t => t.productionId);
  return {
    type: "purchase", status: { not: "void" }, approval: "waiting",
    OR: [
      { approverId: v.id },
      ...(teams.length ? [{ approverId: null, approveProductionId: { in: teams } }] : []),
      ...(v.pos ? [{ approverId: null, approveProductionId: null }] : []), // Finance (and admins)
    ],
  };
}

/** My crew bookings that are on (not templates, not cancelled). */
const myPlansWhere = (v: Viewer): Prisma.CrewPlanWhereInput => ({ isTemplate: false, status: { not: "cancelled" }, OR: [{ pmId: v.id }, { pmId: null, createdById: v.id }] });

/** Everything waiting on me to approve or confirm, each list only when I can act on it. */
export async function approveLists(v: Viewer) {
  const today = ukDay(new Date());
  // TWS materials POs go only to the named approvers, once they're named (16 Dec 2026)
  const { materialsApprovers } = await import("@/lib/twsMaterialsApprovers");
  const named = v.pos ? await materialsApprovers() : [];
  const twsIds = named.length && !named.includes(v.id) ? (await prisma.entity.findMany({ where: { hasSpace: true, spaceKind: "workshop" }, select: { id: true } })).map(e => e.id) : [];
  const poWhere: Prisma.PurchaseOrderWhereInput = twsIds.length
    ? { status: "awaiting_approval", OR: [{ entityId: null }, { entityId: { notIn: twsIds } }, { crewPlanId: { not: null } }, { crewId: { not: null } }, { buildStaffId: { not: null } }] }
    : { status: "awaiting_approval" };
  const [invoices, pos, crewExpenses, expenses, leavePending, plans] = await Promise.all([
    prisma.companyInvoice.findMany({
      where: await invoiceWhere(v), orderBy: [{ dueDate: "asc" }, { id: "asc" }], take: 100,
      select: { id: true, party: true, reference: true, forWhat: true, description: true, netAmount: true, vatAmount: true, dueDate: true, approvalNote: true, fileName: true, emailedInvoice: { select: { name: true } }, approver: { select: { name: true } }, approveProductionId: true },
    }),
    v.pos ? prisma.purchaseOrder.findMany({
      where: poWhere, orderBy: { createdAt: "asc" }, take: 100,
      select: { id: true, number: true, notes: true, createdAt: true, supplierName: true, supplier: { select: { name: true } }, raisedBy: { select: { name: true } }, production: { select: { name: true } }, job: { select: { number: true, title: true } }, crewPlanId: true, entity: { select: { name: true, shortName: true } }, lines: { orderBy: { sortOrder: "asc" }, select: { description: true, quantity: true, unitCost: true } } },
    }) : [],
    v.crewExpenses ? prisma.crewExpense.findMany({
      where: { status: "submitted" }, orderBy: { createdAt: "asc" }, take: 100,
      select: { id: true, kind: true, description: true, amount: true, date: true, fromPlace: true, toPlace: true, miles: true, returnTrip: true, receiptName: true, shift: true, createdAt: true, crew: { select: { name: true } }, pick: { select: { plan: { select: { name: true } } } }, production: { select: { name: true } }, hire: { select: { number: true, title: true } } },
    }) : [],
    v.expenses ? prisma.productionExpense.findMany({
      where: { status: "pending" }, orderBy: { createdAt: "asc" }, take: 100,
      select: { id: true, description: true, supplier: true, netAmount: true, vatAmount: true, date: true, category: true, paymentMethod: true, submittedByUser: { select: { name: true } }, productionLink: { select: { name: true } }, production: true, _count: { select: { documents: true } } },
    }) : [],
    prisma.leaveRequest.findMany({ where: { status: "pending", userId: { not: v.id } }, include: { user: { select: { id: true, name: true } } }, orderBy: { startDate: "asc" }, take: 200 }),
    prisma.crewPlan.findMany({ where: myPlansWhere(v), select: { id: true, name: true, content: true }, orderBy: { updatedAt: "desc" }, take: 60 }),
  ]);
  const more = await moreApprovals(v); // stage 7j: recruitment, staffing costers, H&S sign-offs

  // Holiday requests I decide (my named people; admins: anyone's)
  const leave = [];
  for (const r of leavePending) if (await canDecide({ userId: v.id, role: v.role }, r.userId)) leave.push(r);
  const sums = await summaries([...new Set(leave.map(r => r.userId))]);

  // Worked times on my bookings: queried by them, or agreed and waiting for me, or not sent yet
  const times = [];
  for (const p of plans) {
    const dates = readPlan(p.content).days.map(d => d.date).filter((d): d is string => !!d && d <= today);
    if (!dates.length || dates[dates.length - 1] < addDays(today, -60)) continue;
    const t = await planTimes(p.id);
    if (!t) continue;
    const queried = t.people.flatMap(x => x.days.filter(d => d.state === "queried").map(d => ({ pickId: x.pickId, name: x.name, role: x.role, date: d.date, worked: d.worked, booked: d.booked, note: d.note })));
    const agreed = t.people.reduce((a, x) => a + x.days.filter(d => d.state === "agreed").length, 0);
    if (queried.length || agreed || t.toCheck) times.push({ planId: p.id, name: p.name, queried, agreed, toCheck: t.toCheck });
  }

  return {
    can: { invoices: v.invoices, pos: v.pos, crewExpenses: v.crewExpenses, expenses: v.expenses, leave: leave.length > 0 || v.role === "admin" || (await prisma.user.count({ where: { leaveApproverId: v.id } })) > 0, times: v.crew, ...more.can },
    jobs: more.jobs, offers: more.offers, costers: more.costers, hs: more.hs,
    invoices: invoices.map(r => ({
      id: r.id, party: r.party, reference: r.reference, forWhat: r.forWhat ?? r.description, gross: r2(r.netAmount + r.vatAmount), net: r.netAmount,
      dueDate: iso(r.dueDate), note: r.approvalNote, file: r.emailedInvoice?.name ?? r.fileName ?? null,
      whoApproves: r.approver?.name ?? (r.approveProductionId ? "The show's team" : "Finance"),
    })),
    pos: pos.map(p => ({
      id: p.id, number: p.number, supplier: p.supplier?.name ?? p.supplierName ?? "No supplier yet", total: poTotal(p.lines), raisedBy: p.raisedBy?.name ?? null,
      for: p.crewPlanId ? "Crew booking" : p.production?.name ?? (p.job ? `${p.job.number} ${p.job.title}` : null),
      company: p.entity ? p.entity.shortName ?? p.entity.name : null, notes: p.notes, createdAt: p.createdAt.toISOString(),
      lines: p.lines.map(l => ({ description: l.description, quantity: l.quantity, unitCost: l.unitCost })),
    })),
    crewExpenses: crewExpenses.map(e => ({
      id: e.id, who: e.crew.name, kind: e.kind, description: e.description, amount: e.amount, date: iso(e.date), shift: e.shift,
      trip: e.kind === "mileage" && e.fromPlace && e.toPlace ? `${e.fromPlace} to ${e.toPlace}${e.miles ? `, ${e.miles} miles${e.returnTrip ? " each way" : ""}` : ""}` : null,
      for: e.pick?.plan.name ?? e.production?.name ?? (e.hire ? `${e.hire.number} ${e.hire.title}` : null), receipt: !!e.receiptName,
    })),
    expenses: expenses.map(e => ({
      id: e.id, who: e.submittedByUser?.name ?? null, description: e.description, supplier: e.supplier, gross: r2(e.netAmount + e.vatAmount), date: iso(e.date),
      for: e.productionLink?.name ?? e.production ?? null, category: e.category, paidBy: e.paymentMethod, documents: e._count.documents,
    })),
    leave: leave.map(r => ({
      id: r.id, who: r.user.name, kind: LEAVE_KIND[r.kind as LeaveKind] ?? "Leave", when: leaveWhen({ startDate: iso(r.startDate)!, endDate: iso(r.endDate)!, startHalf: r.startHalf, endHalf: r.endHalf }),
      days: r.days, note: r.note, left: sums.map.get(r.userId)?.left ?? null,
    })),
    times,
  };
}

/** Today's crew on my bookings: who's on, who's clocked in. */
async function todaysCrew(v: Viewer, today: string) {
  const plans = await prisma.crewPlan.findMany({ where: myPlansWhere(v), select: { id: true, name: true, content: true, picks: { where: { status: { in: BUSY } }, select: { id: true, dayIds: true, clocks: { where: { date: today }, select: { outAt: true } } } } }, take: 200 });
  const out = [];
  for (const p of plans) {
    const day = readPlan(p.content).days.find(d => d.date === today);
    if (!day) continue;
    const on = p.picks.filter(k => readIds(k.dayIds).includes(day.id));
    if (!on.length) continue;
    out.push({ planId: p.id, name: p.name, people: on.length, clockedIn: on.filter(k => k.clocks.some(c => !c.outAt)).length, clockedOut: on.filter(k => k.clocks.length && k.clocks.every(c => c.outAt)).length });
  }
  return out;
}

/** My crew bookings for the Crew tab: on now or coming, with places to fill and new answers. */
export async function myBookings(v: Viewer) {
  const today = ukDay(new Date()), since = new Date(Date.now() - 3 * 86_400_000);
  const plans = await prisma.crewPlan.findMany({
    where: myPlansWhere(v), orderBy: { updatedAt: "desc" }, take: 200,
    select: { id: true, name: true, status: true, content: true, venueText: true, venue: { select: { name: true, city: true } }, picks: { select: { id: true, roleId: true, dayIds: true, status: true, answer: true, answeredAt: true } } },
  });
  const asks = await prisma.crewAvailAsk.groupBy({ by: ["planId"], where: { planId: { in: plans.map(p => p.id) }, answeredAt: { gte: since } }, _count: { _all: true } });
  const rows = plans.map(p => {
    const content = readPlan(p.content);
    const dates = content.days.map(d => d.date).filter((d): d is string => !!d).sort();
    const views = p.picks.map(k => ({ id: k.id, roleId: k.roleId, dayIds: readIds(k.dayIds), status: k.status }));
    const open = places(content, views).reduce((a, x) => a + x.open, 0);
    const answers = p.picks.filter(k => k.answeredAt && k.answeredAt >= since).length + (asks.find(a => a.planId === p.id)?._count._all ?? 0);
    const booked = p.picks.filter(k => FILLS.includes(k.status as PickStatus)).length;
    return { id: p.id, name: p.name, status: p.status, first: dates[0] ?? null, last: dates[dates.length - 1] ?? null, where: p.venue ? [p.venue.name, p.venue.city].filter(Boolean).join(", ") : p.venueText, open, answers, booked, roles: content.roles.length };
  });
  const live = rows.filter(r => !r.last || r.last >= addDays(today, -14)).sort((a, b) => (a.first ?? "9").localeCompare(b.first ?? "9"));
  return { today, bookings: live, todayCrew: await todaysCrew(v, today) };
}

/** My tasks: mine to do (not done), and ones waiting for my sign-off. */
export async function myTasks(v: Viewer) {
  const today = ukDay(new Date());
  const select = { id: true, title: true, description: true, status: true, priority: true, dueDate: true, requiresSignoff: true, production: { select: { id: true, name: true } }, assigneeUser: { select: { name: true } } } as const;
  const [mine, signoff] = await Promise.all([
    prisma.task.findMany({ where: { assigneeUserId: v.id, status: { not: "done" } }, select, orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { id: "asc" }], take: 300 }),
    prisma.task.findMany({ where: { signoffUserId: v.id, status: "awaiting_signoff" }, select, orderBy: { dueDate: { sort: "asc", nulls: "last" } }, take: 100 }),
  ]);
  const view = (t: (typeof mine)[number]) => ({
    id: t.id, title: t.title, description: t.description, status: t.status, priority: t.priority, due: iso(t.dueDate), dueWords: dueWords(iso(t.dueDate), today),
    show: t.production?.name ?? null, needsSignoff: t.requiresSignoff, who: t.assigneeUser?.name ?? null,
  });
  return { today, mine: mine.map(view), signoff: signoff.map(view) };
}

/** Tick a task done (or to sign-off), take the tick off, or sign one off. Its assignee, its sign-off person or an admin. */
export async function taskDo(v: Viewer, taskId: number, what: unknown): Promise<{ ok: true; status: string } | { error: string; status?: number }> {
  const t = await prisma.task.findUnique({ where: { id: taskId }, select: { id: true, title: true, status: true, assigneeUserId: true, createdByUserId: true, signoffUserId: true, requiresSignoff: true, productionId: true } });
  if (!t) return { error: "That task isn't there any more", status: 404 };
  const mine = v.role === "admin" || t.assigneeUserId === v.id || t.createdByUserId === v.id;
  const name = v.name ?? "Someone";
  if (what === "done") {
    if (!mine) return { error: "It isn't your task", status: 403 };
    if (t.status === "done" || t.status === "awaiting_signoff") return { ok: true, status: t.status };
    if (t.requiresSignoff && t.signoffUserId) {
      await prisma.task.update({ where: { id: t.id }, data: { status: "awaiting_signoff" } });
      if (t.signoffUserId !== v.id) await notify([t.signoffUserId], { title: "Sign-off required", body: t.title, link: t.productionId ? `/productions/${t.productionId}?tab=tasks` : "/tasks", kind: "signoff_needed" }).catch(() => null);
      return { ok: true, status: "awaiting_signoff" };
    }
    await prisma.task.update({ where: { id: t.id }, data: { status: "done", doneByName: name, doneAt: new Date(), doneByCrewId: null } });
    await repeatIfDone(t.id).catch(() => null); // a repeating task: the next one (14 Dec 2026)
    return { ok: true, status: "done" };
  }
  if (what === "undo") {
    if (!mine) return { error: "It isn't your task", status: 403 };
    await prisma.task.update({ where: { id: t.id }, data: { status: "todo", doneByName: null, doneAt: null, doneByCrewId: null } });
    return { ok: true, status: "todo" };
  }
  if (what === "signoff") {
    if (t.signoffUserId !== v.id && v.role !== "admin") return { error: "Someone else signs this one off", status: 403 };
    if (t.status !== "awaiting_signoff") return { error: "It isn't waiting for sign-off", status: 409 };
    await prisma.task.update({ where: { id: t.id }, data: { status: "done", signoffAt: new Date(), doneByName: name, doneAt: new Date(), doneByCrewId: null } });
    await repeatIfDone(t.id).catch(() => null);
    return { ok: true, status: "done" };
  }
  return { error: "Tick it done, take the tick off, or sign it off" };
}

/** My week from a Monday: my shows and crew places (as staff), my leave, my bookings as PM, tasks due and bank holidays. */
export async function myWeek(v: Viewer, monday: string) {
  const days = weekDays(monday), from = days[0], to = days[6];
  const [items, tasks, plans] = await Promise.all([
    staffItems([v.id], from, to, null),
    prisma.task.findMany({ where: { assigneeUserId: v.id, status: { not: "done" }, dueDate: { gte: new Date(`${from}T00:00:00Z`), lt: new Date(`${addDays(to, 1)}T00:00:00Z`) } }, select: { id: true, title: true, dueDate: true, production: { select: { name: true } } } }),
    prisma.crewPlan.findMany({ where: myPlansWhere(v), select: { id: true, name: true, content: true } }),
  ]);
  type Item = { kind: "show" | "crew" | "leave" | "booking" | "task" | "bank"; label: string; sub: string | null; pending?: boolean; planId?: number; taskId?: number };
  const out = new Map<string, Item[]>(days.map(d => [d, []]));
  for (const it of items.get(v.id) ?? []) for (const d of days) {
    if (it.days ? it.days.includes(d) : it.from <= d && d <= it.to) out.get(d)!.push({ kind: it.kind === "leave" ? "leave" : it.kind === "crew" ? "crew" : "show", label: it.label, sub: it.sub ?? null, pending: !!it.pending });
  }
  for (const p of plans) {
    const content = readPlan(p.content);
    for (const d of datesOf(content, content.days.map(x => x.id))) if (out.has(d)) out.get(d)!.push({ kind: "booking", label: p.name, sub: null, planId: p.id });
  }
  for (const t of tasks) { const d = iso(t.dueDate)!; out.get(d)?.push({ kind: "task", label: t.title, sub: t.production?.name ?? null, taskId: t.id }); }
  for (const d of days) if (BANK_HOLIDAYS.has(d)) out.get(d)!.unshift({ kind: "bank", label: "Bank holiday", sub: null });
  return { monday, today: ukDay(new Date()), days: days.map(d => ({ date: d, items: out.get(d)! })) };
}

/** What needs me today, for the top of Today, and today's crew. */
export async function needs(v: Viewer) {
  const today = ukDay(new Date());
  const [a, b, t] = await Promise.all([approveLists(v), myBookings(v), myTasks(v)]);
  const counts: Record<(typeof NEED_ORDER)[number], number> = {
    times: a.times.reduce((n, x) => n + x.queried.length + x.agreed, 0),
    answers: b.bookings.reduce((n, x) => n + x.answers, 0),
    places: b.bookings.filter(x => x.status !== "quote" && (!x.last || x.last >= today) && (!x.first || x.first <= addDays(today, 14))).reduce((n, x) => n + x.open, 0),
    invoices: a.invoices.length, pos: a.pos.length, crewExpenses: a.crewExpenses.length, expenses: a.expenses.length, leave: a.leave.length,
    tasks: t.mine.filter(x => x.dueWords).length, signoff: t.signoff.length,
    recruitment: a.jobs.length + a.offers.length, costers: a.costers.length, hs: a.hs.length,
  };
  const list = NEED_ORDER.map(k => needLine(k, counts[k])).filter((x): x is Need => !!x);
  return { today, needs: list, todayCrew: b.todayCrew, tasksToday: t.mine.filter(x => x.dueWords).slice(0, 5) };
}
