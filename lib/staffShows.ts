// Phone apps stage 6 (9 Dec 2026): PMs and their shows in the PSG Hub app. The shows list with how each
// budget stands, a show's home, its budget by department (with Raise a PO), schedule and call sheets, crew,
// and H&S read-and-sign with "remind the ones who haven't signed". Every look-up goes through the same
// production access check as the website (team, companies, hidden tabs). Changing things mostly uses the
// Hub's own routes (Add spend, new call sheet, sending it, app access); raising a PO and reminding are here.
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { canAccess, hiddenSectionsFor, parsePerms } from "@/lib/permissions";
import { requireProductionAccess } from "@/lib/access";
import { loadProductionsForViewer } from "@/lib/productionList";
import { buildBudgetReport, type ReportMovement, type ReportTourStop } from "@/lib/budgetReport";
import { budgetWarnings } from "@/lib/budgetAlertsCore";
import { afterBudgetChange } from "@/lib/budgetAlerts";
import { createPurchaseOrder, poLines, twsEntityIds, PO_STATUS, poTotal } from "@/lib/purchaseOrders";
import { STATUS_LABELS } from "@/lib/productionStatus";
import { pmSignsView } from "@/lib/showCrew";
import { accessEndsOn, accessOpen, getOutOf } from "@/lib/showCrewCore";
import { readPlan } from "@/lib/crewPlanCore";
import { FILLS, places, readIds, type PickStatus } from "@/lib/crewPickCore";
import { notify } from "@/lib/clientPortal";
import { ukDay } from "@/lib/dateRules";
import { budgetStatus, remindTitle, showOrder, REMIND_GAP_HOURS } from "@/lib/staffShowsCore";
import { supplierWhere } from "@/lib/staffOfficeCore";
import { SCHEDULE_INCLUDE, shapeSchedule } from "@/lib/productionSchedules";
import { dayTotals } from "@/lib/scheduleGrid";

export type ShowViewer = { id: number; role: string; productions: boolean; hidden: Set<string> };
type Fail = { error: string; status: number };

/** PSG staff (admin or member) and whether they have the Productions area. Null for anyone else. */
export async function showViewer(): Promise<ShowViewer | null> {
  const session = await auth();
  const u = session?.user as { id?: string; role?: string; permissions?: string | null } | undefined;
  const id = Number(u?.id), role = u?.role ?? "";
  if (!id || (role !== "admin" && role !== "member")) return null;
  return { id, role, productions: role === "admin" || canAccess(parsePerms(u?.permissions ?? null), "productions", role), hidden: hiddenSectionsFor(role, u?.permissions) };
}

const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const venueOf = (p: { venue: string | null; venueRef: { name: string; city: string | null } | null }) => (p.venueRef ? [p.venueRef.name, p.venueRef.city].filter(Boolean).join(", ") : p.venue);

/** Access to one show (and a section of it), as on the website. */
async function access(id: number, section?: string): Promise<{ userId: number; hidden: Set<string> } | Fail> {
  const a = await requireProductionAccess(id, section);
  if ("error" in a) return { error: a.error.status === 403 ? "You don't have access to this show" : "That show isn't there", status: a.error.status };
  if (!(await prisma.production.count({ where: { id } }))) return { error: "That show isn't there", status: 404 };
  return { userId: a.userId, hidden: a.hidden };
}

// What the budget report needs, for one show or many
const BUDGET_SELECT = {
  budgetLines: { orderBy: { department: "asc" as const }, select: { id: true, department: true, description: true, nominalCode: true, budgeted: true, notes: true, expenses: { orderBy: { createdAt: "desc" as const }, select: { id: true, phase: true, description: true, estimated: true, committed: true, spent: true, supplier: true, poNumber: true, paymentDue: true, issuedForPayment: true, vatExempt: true, notes: true, isPSGExpense: true, paymentMethod: true } } } },
  haulageMovements: { select: { haulageCompany: true, fromLocation: true, toLocation: true, departureAt: true, cargo: true, estimatedCost: true, actualCost: true, rechargeable: true, budgetLineId: true } },
  tourStops: { select: { stopNumber: true, contraEstimate: true, contraActual: true, venue: { select: { name: true } } } },
} as const;
type BudgetRows = { budgetLines: { id: number; department: string; description: string; nominalCode: string | null; budgeted: number; notes: string | null; expenses: { id: number; phase: string; description: string; estimated: number; committed: number; spent: number; supplier: string | null; poNumber: string | null; paymentDue: Date | null; issuedForPayment: boolean; vatExempt: boolean; notes: string | null; isPSGExpense: boolean; paymentMethod: string | null }[] }[]; haulageMovements: (Omit<ReportMovement, "departureAt"> & { departureAt: Date })[]; tourStops: ReportTourStop[] };
const report = (p: BudgetRows) => buildBudgetReport(
  p.budgetLines.map(l => ({ ...l, expenses: l.expenses.map(x => ({ ...x, paymentDue: day(x.paymentDue) })) })),
  p.haulageMovements.map(m => ({ ...m, departureAt: m.departureAt.toISOString() })),
  p.tourStops,
);

/** The shows list: the ones this person can see, with how each budget stands and what's next. */
export async function showsList(v: ShowViewer) {
  const prods = await loadProductionsForViewer();
  const budget = !v.hidden.has("budget");
  const rows = budget && prods.length ? await prisma.production.findMany({ where: { id: { in: prods.map(p => p.id) } }, select: { id: true, ...BUDGET_SELECT } }) : [];
  const now = new Date();
  const shows = prods.map(p => {
    const b = rows.find(r => r.id === p.id);
    const t = b ? report(b).totals : null;
    const next = p.events.find(e => e.endAt >= now);
    return {
      id: p.id, name: p.name, status: p.status, statusLabel: STATUS_LABELS[p.status] ?? p.status,
      start: day(p.startDate), end: day(p.endDate), venue: venueOf(p),
      budget: t && (t.allocation || t.net) ? budgetStatus(t.allocation, t.net) : null,
      next: next ? { title: next.title, at: next.startAt.toISOString() } : null,
      mine: p.team.some(m => m.user.id === v.id),
    };
  }).sort(showOrder);
  return { shows, budget };
}

const flagList = (raw: string | null) => { try { const v = JSON.parse(raw ?? "[]"); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []; } catch { return []; } };

/** A show's home: dates, team, budget, the next few things on the schedule, call sheets, crew and H&S at a glance. */
export async function showHome(v: ShowViewer, id: number) {
  const a = await access(id);
  if ("error" in a) return a;
  const today = ukDay(new Date());
  const p = await prisma.production.findUniqueOrThrow({
    where: { id },
    select: {
      id: true, name: true, status: true, startDate: true, endDate: true, venue: true, isTour: true, logoUrl: true,
      venueRef: { select: { name: true, city: true } }, team: { select: { user: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } },
      ...BUDGET_SELECT,
    },
  });
  const h = a.hidden;
  const r = h.has("budget") ? null : report(p);
  const [events, sheets, crew, bookings, asks, signs, reports] = await Promise.all([
    prisma.event.findMany({ where: { productionId: id, endAt: { gte: new Date(`${today}T00:00:00Z`) } }, orderBy: { startAt: "asc" }, take: 4, select: { id: true, title: true, type: true, startAt: true, endAt: true, location: true } }),
    // Production schedules (13 Dec 2026, replacing call sheets on the phone too)
    h.has("callsheets") ? [] : prisma.productionSchedule.findMany({ where: { productionId: id }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, version: true, sentAt: true, changedAt: true, days: { select: { date: true }, orderBy: { date: "asc" } } } }),
    h.has("crew") ? 0 : prisma.productionCrew.count({ where: { productionId: id } }),
    h.has("crew") ? 0 : prisma.crewPlan.count({ where: { productionId: id, isTemplate: false, status: { not: "cancelled" } } }),
    h.has("crew") ? 0 : prisma.showCrewAccess.count({ where: { productionId: id, status: "asked" } }),
    h.has("hs") ? [] : pmSignsView(id),
    // Show reports (phone app stage 7m): how many, and the latest with its flagged sections
    h.has("reports") ? [] : prisma.showReport.findMany({ where: { productionId: id }, orderBy: [{ reportDate: "desc" }, { id: "desc" }], select: { id: true, reportDate: true, performanceNumber: true, flags: true } }),
  ]);
  // The schedule with the soonest day from today
  const next = sheets.map(s => ({ s, d: s.days.map(x => day(x.date)!).find(d => d >= today) ?? null })).filter(x => x.d).sort((a, b) => a.d!.localeCompare(b.d!))[0] ?? null;
  return {
    id: p.id, name: p.name, status: p.status, statusLabel: STATUS_LABELS[p.status] ?? p.status, start: day(p.startDate), end: day(p.endDate),
    venue: venueOf(p), isTour: p.isTour, team: p.team.map(t => t.user.name).filter(Boolean),
    budget: r ? { ...budgetStatus(r.totals.allocation, r.totals.net), warnings: budgetWarnings([...r.lineById.values()], r.totals).slice(0, 3).map(w => ({ label: w.label, level: w.level })) } : null,
    schedule: events.map(e => ({ ...e, startAt: e.startAt.toISOString(), endAt: e.endAt.toISOString() })),
    schedules: h.has("callsheets") ? null : { count: sheets.length, next: next ? { id: next.s.id, name: next.s.name, date: next.d, version: next.s.version, sent: !!next.s.sentAt, changed: !!(next.s.sentAt && next.s.changedAt && next.s.changedAt > next.s.sentAt) } : null },
    crew: h.has("crew") ? null : { people: crew, bookings, asks },
    hs: h.has("hs") ? null : { toSign: signs.filter(d => d.crewSign).length, waiting: signs.reduce((n, d) => n + d.waiting.length, 0) },
    reports: h.has("reports") ? null : {
      count: reports.length,
      latest: reports[0] ? { id: reports[0].id, date: day(reports[0].reportDate), number: reports[0].performanceNumber, flags: flagList(reports[0].flags).length } : null,
    },
  };
}

/** A show's budget by department: each line's allocation, net and gross, its spend, and the show's POs. */
export async function showBudget(v: ShowViewer, id: number) {
  const a = await access(id, "budget");
  if ("error" in a) return a;
  const p = await prisma.production.findUniqueOrThrow({ where: { id }, select: { id: true, name: true, ...BUDGET_SELECT } });
  const r = report(p);
  const pos = await prisma.purchaseOrder.findMany({
    where: { productionId: id }, orderBy: { createdAt: "desc" }, take: 200,
    select: { id: true, number: true, status: true, supplierName: true, createdAt: true, sentBackNote: true, supplier: { select: { name: true } }, raisedBy: { select: { name: true } }, lines: { select: { quantity: true, unitCost: true } } },
  });
  const fig = (f: { allocation: number; net: number; gross: number; pm: number }) => ({ ...budgetStatus(f.allocation, f.net), gross: Math.round(f.gross * 100) / 100, pm: Math.round(f.pm * 100) / 100 });
  return {
    id: p.id, name: p.name, totals: fig(r.totals),
    departments: r.departments.map(d => ({
      name: d.name, ...fig(d),
      lines: d.lines.map(l => ({
        id: l.id, description: l.description, nominalCode: l.nominalCode, ...fig(l),
        spend: [...l.items, ...l.psgItems].map(x => ({ id: x.id!, description: x.description, supplier: x.supplier, poNumber: x.poNumber, phase: x.phase, net: x.committed, gross: x.spent, psg: !!x.isPSGExpense })),
        haulage: l.movements.length,
      })),
    })),
    other: [
      ...(r.unlinkedHaulage.movements.length ? [{ label: "Haulage not on a line", net: r.unlinkedHaulage.net }] : []),
      ...(r.contra.stops.some(s => s.contraActual || s.contraEstimate) ? [{ label: "Venue contra", net: r.contra.net }] : []),
    ],
    pos: pos.map(o => ({ id: o.id, number: o.number, status: o.status, statusLabel: PO_STATUS[o.status] ?? o.status, supplier: o.supplier?.name ?? o.supplierName ?? "No supplier yet", total: poTotal(o.lines), raisedBy: o.raisedBy?.name ?? null, createdAt: o.createdAt.toISOString(), sentBack: o.status === "draft" ? o.sentBackNote : null })),
  };
}

/** Suppliers matching what's typed, for Raise a PO. */
export async function findSuppliers(q: string) {
  const t = q.trim().slice(0, 60);
  return prisma.supplier.findMany({ where: supplierWhere(t), select: { id: true, name: true }, orderBy: { name: "asc" }, take: 25 });
}

/**
 * Raise a PO against a budget line from the phone: a PSG PO on the show, sent to Finance to approve (as every
 * PSG PO is). Unless told not to, its net total also goes on the line as spend with the PO number, so the
 * budget shows it as committed straight away.
 */
export async function raisePo(v: ShowViewer, id: number, b: Record<string, unknown>) {
  const a = await access(id, "budget");
  if ("error" in a) return a;
  const lineId = Number(b.lineId);
  const line = Number.isInteger(lineId) ? await prisma.budgetLine.findFirst({ where: { id: lineId, productionId: id }, select: { id: true, department: true, description: true } }) : null;
  if (!line) return { error: "Pick the budget line it's for", status: 400 };
  const show = await prisma.production.findUniqueOrThrow({ where: { id }, select: { entityId: true } });
  const entityId = show.entityId && !(await twsEntityIds()).includes(show.entityId) ? show.entityId : null;
  const supplierId = b.supplierId ? Number(b.supplierId) : null;
  const supplier = supplierId ? await prisma.supplier.findUnique({ where: { id: supplierId }, select: { id: true, name: true } }) : null;
  if (supplierId && !supplier) return { error: "Unknown supplier", status: 400 };
  const supplierName = !supplier && typeof b.supplierName === "string" && b.supplierName.trim() ? b.supplierName.trim().slice(0, 120) : null;
  if (!supplier && !supplierName) return { error: "Who is it from? Pick or type the supplier", status: 400 };
  const l = await poLines(b.lines, entityId);
  if ("error" in l) return { error: l.error, status: 400 };
  const notes = typeof b.notes === "string" && b.notes.trim() ? b.notes.trim().slice(0, 1000) : null;
  const po = await createPurchaseOrder({
    entityId, userId: v.id, jobId: null, productionId: id, supplierId: supplier?.id ?? null, supplierName, submit: true, lines: l.lines,
    notes: [`Budget line: ${line.department}: ${line.description}`, notes].filter(Boolean).join("\n"),
  });
  let expenseId: number | null = null;
  if (b.addToBudget !== false) {
    const x = await prisma.expense.create({
      data: {
        budgetLineId: line.id, phase: typeof b.phase === "string" && b.phase ? b.phase.slice(0, 40) : "Capitalisation",
        description: l.lines.length === 1 ? l.lines[0].description : `${l.lines[0].description} and ${l.lines.length - 1} more`,
        committed: po.total, supplier: supplier?.name ?? supplierName, poNumber: po.number, notes: "PO raised in the phone app",
      },
      select: { id: true },
    });
    expenseId = x.id;
    await afterBudgetChange(id);
  }
  return { po: { id: po.id, number: po.number, status: po.status, statusLabel: PO_STATUS[po.status] ?? po.status, total: po.total }, expenseId };
}

/** The schedule (from a week ago on) and the production schedules, oldest first. */
export async function showSchedule(v: ShowViewer, id: number) {
  const a = await access(id);
  if ("error" in a) return a;
  const since = new Date(Date.now() - 7 * 86_400_000);
  const [p, events, sheets] = await Promise.all([
    prisma.production.findUniqueOrThrow({ where: { id }, select: { id: true, name: true, logoUrl: true } }),
    prisma.event.findMany({ where: { productionId: id, endAt: { gte: since } }, orderBy: { startAt: "asc" }, take: 300, select: { id: true, title: true, type: true, startAt: true, endAt: true, location: true, notes: true } }),
    a.hidden.has("callsheets") ? [] : prisma.productionSchedule.findMany({
      where: { productionId: id }, orderBy: { createdAt: "asc" },
      select: { id: true, name: true, venue: true, version: true, sentAt: true, changedAt: true, days: { select: { date: true }, orderBy: { date: "asc" } }, sends: { orderBy: { sentAt: "desc" }, take: 1, select: { sentAt: true, recipients: true, sentByName: true } } },
    }),
  ]);
  return {
    id: p.id, name: p.name, logoUrl: p.logoUrl, schedulesShown: !a.hidden.has("callsheets"),
    events: events.map(e => ({ ...e, startAt: e.startAt.toISOString(), endAt: e.endAt.toISOString() })),
    schedules: sheets.map(s => {
      const last = s.sends[0];
      let count = 0;
      try { count = last ? (JSON.parse(last.recipients) as unknown[]).length : 0; } catch { count = 0; }
      const days = s.days.map(d => day(d.date)!);
      return {
        id: s.id, name: s.name, venue: s.venue, version: s.version, first: days[0] ?? null, last: days[days.length - 1] ?? null, days: days.length,
        sentAt: s.sentAt?.toISOString() ?? null, changed: !!(s.sentAt && s.changedAt && s.changedAt > s.sentAt),
        lastSend: last ? { at: last.sentAt.toISOString(), by: last.sentByName, count } : null,
      };
    }),
  };
}

/** One production schedule for the phone: as the website reads it, plus each day's people on and hours. */
export async function showProductionSchedule(v: ShowViewer, id: number, scheduleId: number) {
  const a = await access(id);
  if ("error" in a) return a;
  if (a.hidden.has("callsheets")) return { error: "Not found", status: 404 };
  const raw = await prisma.productionSchedule.findFirst({ where: { id: scheduleId, productionId: id }, include: SCHEDULE_INCLUDE });
  if (!raw) return { error: "That schedule isn't there any more", status: 404 };
  const sc = shapeSchedule(raw);
  const p = await prisma.production.findUniqueOrThrow({ where: { id }, select: { name: true } });
  return {
    ...sc, show: p.name, sentAt: sc.sentAt?.toISOString() ?? null,
    lastSend: sc.lastSend ? { ...sc.lastSend, sentAt: sc.lastSend.sentAt.toISOString() } : null,
    days: sc.days.map(d => {
      const t = d.noCalls ? null : dayTotals(d.rows, sc.columns);
      return { ...d, totals: t ? { peak: t.peak, hours: t.hours, start: t.start, end: t.end, roles: sc.columns.filter(c => t.byColumn[c.id]?.peak).map(c => ({ id: c.id, peak: t.byColumn[c.id].peak, hours: t.byColumn[c.id].hours })) } : null };
    }),
  };
}

/** Who's on the show: crew on the Crew tab, the show's crew bookings, and who can see it in the app. */
export async function showCrew(v: ShowViewer, id: number) {
  const a = await access(id, "crew");
  if ("error" in a) return a;
  const today = ukDay(new Date());
  const [p, crew, plans, accessRows] = await Promise.all([
    prisma.production.findUniqueOrThrow({ where: { id }, select: { id: true, name: true, endDate: true, startDate: true, tourStops: { select: { endDate: true } } } }),
    prisma.productionCrew.findMany({ where: { productionId: id }, orderBy: { createdAt: "asc" }, select: { id: true, role: true, startDate: true, endDate: true, bookedVia: true, viaCompany: true, crew: { select: { id: true, name: true, discipline: true, phone: true } } } }),
    prisma.crewPlan.findMany({ where: { productionId: id, isTemplate: false, status: { not: "cancelled" } }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, status: true, content: true, picks: { select: { id: true, roleId: true, dayIds: true, status: true } } } }),
    prisma.showCrewAccess.findMany({ where: { productionId: id, status: { in: ["asked", "given"] } }, orderBy: { askedAt: "asc" }, select: { status: true, crew: { select: { id: true, name: true, discipline: true } } } }),
  ]);
  const endsOn = accessEndsOn(getOutOf(p));
  return {
    id: p.id, name: p.name,
    people: crew.map(c => ({ id: c.id, crewId: c.crew.id, name: c.crew.name, discipline: c.crew.discipline, role: c.role, phone: c.crew.phone, start: day(c.startDate), end: day(c.endDate), via: c.bookedVia === "psg" ? null : c.bookedVia === "company" ? (c.viaCompany ?? "Another company") : "Direct with the producer" })),
    bookings: plans.map(pl => {
      const content = readPlan(pl.content);
      const dates = content.days.map(d => d.date).filter((d): d is string => !!d).sort();
      const views = pl.picks.map(k => ({ id: k.id, roleId: k.roleId, dayIds: readIds(k.dayIds), status: k.status }));
      return { id: pl.id, name: pl.name, status: pl.status, first: dates[0] ?? null, last: dates[dates.length - 1] ?? null, open: places(content, views).reduce((n, x) => n + x.open, 0), booked: pl.picks.filter(k => FILLS.includes(k.status as PickStatus)).length };
    }),
    app: {
      open: accessOpen("given", endsOn, today), endsOn,
      asked: accessRows.filter(r => r.status === "asked").map(r => r.crew),
      given: accessRows.filter(r => r.status === "given").map(r => r.crew),
    },
  };
}

/** H&S: the documents crew read and sign in the app (who has, who hasn't) and the toolbox talk sign-offs. */
export async function showHs(v: ShowViewer, id: number) {
  const a = await access(id, "hs");
  if ("error" in a) return a;
  const [p, docs, talks, talkCount] = await Promise.all([
    prisma.production.findUniqueOrThrow({ where: { id }, select: { id: true, name: true } }),
    pmSignsView(id),
    prisma.toolboxTalkSignature.findMany({ where: { productionId: id }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, signeeName: true, venueName: true, employer: true, createdAt: true } }),
    prisma.toolboxTalkSignature.count({ where: { productionId: id } }),
  ]);
  return {
    id: p.id, name: p.name,
    docs: docs.map(d => ({ id: d.id, name: d.name, crewSign: d.crewSign, version: d.version, signed: d.signed.map(s => ({ name: s.name, at: s.at.toISOString() })), waiting: d.waiting })),
    toolbox: { count: talkCount, recent: talks.map(t => ({ ...t, createdAt: t.createdAt.toISOString() })) },
  };
}

/**
 * Remind the crew who haven't signed (one document, or all of them) with a notification in their app. Anyone
 * reminded about the same document in the last REMIND_GAP_HOURS is left alone, so a double tap sends once.
 */
export async function remindToSign(v: ShowViewer, id: number, docId: number | null) {
  const a = await access(id, "hs");
  if ("error" in a) return a;
  const p = await prisma.production.findUniqueOrThrow({ where: { id }, select: { name: true, startDate: true, endDate: true, tourStops: { select: { endDate: true } } } });
  if (!accessOpen("given", accessEndsOn(getOutOf(p)), ukDay(new Date()))) return { error: "Crew can't see this show in the app any more (it's over a week after the get-out)", status: 400 };
  const docs = await prisma.hSDocument.findMany({
    where: { productionId: id, crewSign: true, ...(docId ? { id: docId } : {}) },
    select: { id: true, name: true, version: true, signs: { select: { crewId: true, version: true } } },
  });
  if (docId && !docs.length) return { error: "That document isn't one crew sign in the app", status: 400 };
  const people = await prisma.showCrewAccess.findMany({ where: { productionId: id, status: "given" }, select: { crew: { select: { id: true, name: true, userId: true } } } });
  const since = new Date(Date.now() - REMIND_GAP_HOURS * 3_600_000);
  let sent = 0, held = 0;
  const noApp: string[] = [];
  for (const d of docs) {
    const done = new Set(d.signs.filter(s => s.version === d.version).map(s => s.crewId));
    const title = remindTitle(d.name, p.name);
    for (const { crew } of people) {
      if (done.has(crew.id)) continue;
      if (!crew.userId) { noApp.push(crew.name); continue; }
      if (await prisma.notification.count({ where: { userId: crew.userId, title, createdAt: { gte: since } } })) { held++; continue; }
      await notify([crew.userId], { kind: "crew_booking", title, body: "Open the show in the PSG Hub app to read it and sign.", link: null });
      sent++;
    }
  }
  return { sent, held, noApp: [...new Set(noApp)] };
}
