// Events stage 4.5 (19 Dec 2026): an event's wrap-up. The events lead, PM, Finance and directors keep it; the lead,
// Finance and directors close the event and send the agreed extras to Finance.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEvent } from "@/lib/events";
import { eventsRules } from "@/lib/eventSettings";
import { roleSees, type EventsRole } from "@/lib/eventsCore";
import { buildBudgetReport } from "@/lib/budgetReport";
import { stagePaid } from "@/lib/eventFeeWarnCore";
import { afterList, budgetRows, closeBlockers, extras, feeLine, margin, readWrapJson } from "@/lib/eventWrapCore";

export const canEditWrap = (r: EventsRole | null) => r === "lead" || r === "pm" || r === "finance" || r === "director";
export const canCloseEvent = (r: EventsRole | null) => r === "lead" || r === "finance" || r === "director";

export async function loadWrap(id: string, edit: boolean) {
  const got = await requireEvent(id);
  if ("error" in got) return got;
  if (!roleSees(got.v.eventsRole, "wrap", await eventsRules())) return { error: NextResponse.json({ error: "Wrap-up isn't part of your events role" }, { status: 403 }) };
  if (edit && !canEditWrap(got.v.eventsRole)) return { error: NextResponse.json({ error: "Only the events lead, PM, Finance and directors can change the wrap-up" }, { status: 403 }) };
  return got;
}

/** Everything the Wrap-up section shows, worked out from the budget, fee, contract and site log. */
export async function wrapData(eventId: number) {
  const e = await prisma.eventRecord.findUnique({
    where: { id: eventId },
    select: {
      id: true, status: true, value: true, marginTarget: true, wrap: true, extrasSent: true, extrasSentAt: true, extrasSentBy: true, closedAt: true, closedBy: true, closeMargin: true, rebookId: true, productionId: true,
      contracts: { select: { id: true, title: true, amount: true, status: true, kind: true } },
      ratings: { orderBy: [{ kind: "asc" }, { createdAt: "asc" }] },
      bookings: { where: { status: "booked" }, select: { supplierId: true, supplierName: true, supplier: { select: { name: true } } } },
      _count: { select: { issues: true } },
      production: { select: { name: true, startDate: true,
        feeStages: { where: { kind: "event" }, select: { amount: true, dueDate: true, paidAt: true, invoice: { select: { status: true, voidedAt: true, paidAt: true } } } },
        budgetLines: { select: { id: true, department: true, description: true, nominalCode: true, budgeted: true, notes: true, expenses: { select: { phase: true, description: true, estimated: true, committed: true, spent: true, supplier: true, poNumber: true, paymentDue: true, issuedForPayment: true, vatExempt: true, notes: true, isPSGExpense: true } } } },
        haulageMovements: { select: { haulageCompany: true, fromLocation: true, toLocation: true, departureAt: true, cargo: true, estimatedCost: true, actualCost: true, rechargeable: true, budgetLineId: true } } } },
    },
  });
  if (!e) return null;
  const p = e.production;
  const report = buildBudgetReport(
    p.budgetLines.map(l => ({ ...l, expenses: l.expenses.map(x => ({ ...x, paymentDue: x.paymentDue?.toISOString() ?? null })) })),
    p.haulageMovements.map(m => ({ ...m, departureAt: m.departureAt.toISOString() })), [],
  );
  const budget = budgetRows(report.departments);
  const sent = (() => { try { return e.extrasSent ? (JSON.parse(e.extrasSent) as { id: number; title: string; amount: number }[]) : []; } catch { return []; } })();
  const x = extras(e.contracts, sent);
  const w = readWrapJson(e.wrap);
  const incidents = await prisma.incident.groupBy({ by: ["kind"], where: { productionId: e.productionId }, _count: { _all: true } });
  const count = (k: string) => incidents.find(i => i.kind === k)?._count._all ?? 0;
  const rebook = e.rebookId ? await prisma.eventRecord.findUnique({ where: { id: e.rebookId }, select: { id: true, production: { select: { name: true } } } }) : null;
  const rated = new Set(e.ratings.map(r => `${r.kind}:${r.name}`));
  const toRate = [...new Map(e.bookings.map(b => [b.supplier?.name ?? b.supplierName ?? "", { name: b.supplier?.name ?? b.supplierName ?? "", supplierId: b.supplierId }])).values()].filter(b => b.name && !rated.has(`supplier:${b.name}`));
  const m = margin(e.value, x.total, budget.actual);
  return {
    e, wrap: w, budget, margin: m, marginTarget: e.marginTarget, extras: x,
    fee: feeLine(p.feeStages.map(s => ({ amount: s.amount, paid: stagePaid(s), paidAt: s.paidAt ?? s.invoice?.paidAt ?? null })), p.startDate),
    safety: { accidents: count("accident"), nearMisses: count("near_miss"), other: incidents.reduce((t, i) => t + i._count._all, 0) - count("accident") - count("near_miss"), issues: e._count.issues },
    ratings: e.ratings.map(r => ({ id: r.id, kind: r.kind, name: r.name, supplierId: r.supplierId, score: r.score, note: r.note, byName: r.byName })),
    toRate,
    after: afterList(w, rebook ? { id: rebook.id, name: rebook.production.name } : null),
    rebook: rebook ? { id: rebook.id, name: rebook.production.name } : null,
    blockers: closeBlockers(w, x, e.status),
  };
}

export async function wrapJson(eventId: number, role: EventsRole | null) {
  const d = await wrapData(eventId);
  if (!d) return null;
  const { e, ...rest } = d;
  return {
    ...rest, status: e.status, canEdit: canEditWrap(role), canClose: canCloseEvent(role),
    extrasSentAt: e.extrasSentAt, extrasSentBy: e.extrasSentBy, closedAt: e.closedAt, closedBy: e.closedBy, closeMargin: e.closeMargin,
  };
}
