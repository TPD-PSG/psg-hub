// PM fee and retainer billing (12 Dec 2026, Toby): Finance › Production Management lists each show's fee
// stages and retainer months still to invoice, and makes their draft sales invoices: a show's stages all at
// once (each due on its milestone), a retainer one invoice a month with a line per playing week. A stage or
// month is linked to its invoice, so invoiced and paid come from the invoice. Rules in lib/pmBillingCore.ts.
import { prisma } from "@/lib/prisma";
import { saveLines } from "@/lib/salesInvoices";
import { logInvoice } from "@/lib/invoiceHistory";
import { londonToday } from "@/lib/today";
import { EVENT_FEE_NOMINAL } from "@/lib/eventsCore";
import { milestoneLabel, monthName, monthsName, playingDays, retainerLine, retainerMonths, retainerWeeks, stageDue, weekVenue, type RunInfo } from "@/lib/pmBillingCore";

export const FEE_NOMINAL = "4000", RETAINER_NOMINAL = "4001"; // Production Management · Retainer Production Management
const r2 = (n: number) => Math.round(n * 100) / 100;
const atNoon = (s: string) => new Date(`${s}T12:00:00Z`);

/** What a fee stage is for, on its invoice: the PM fee, or an event management payment (events stage 1.3). */
const what = (kind: string) => (kind === "event" ? "event management fee" : "production management fee");

/** A stage's own invoice counts while it isn't void. */
const live = (i: { status: string; voidedAt?: Date | null } | null | undefined) => !!i && i.status !== "void" && !i.voidedAt;

/** Bring stages tied to a milestone up to the production's dates (after its key dates change). */
export async function syncFeeStageDates(productionId: number) {
  const [stages, keyDates] = await Promise.all([
    prisma.feeStage.findMany({ where: { productionId, milestone: { not: null }, OR: [{ invoiceId: null }, { invoice: { status: "void" } }] }, select: { id: true, milestone: true, offsetDays: true, dueDate: true } }), // an invoiced stage keeps its invoice's date
    prisma.productionKeyDate.findMany({ where: { productionId }, select: { type: true, startDate: true } }),
  ]);
  for (const s of stages) {
    const due = stageDue(s, keyDates);
    if (due && due !== (s.dueDate ? s.dueDate.toISOString().slice(0, 10) : null)) await prisma.feeStage.update({ where: { id: s.id }, data: { dueDate: atNoon(due) } });
  }
}

const RUN = {
  isTour: true, startDate: true, endDate: true,
  keyDates: { select: { type: true, startDate: true, endDate: true } },
  performanceSchedule: { select: { weekPattern: true, matineePattern: true, matinee2Pattern: true } },
  performanceOverrides: { select: { date: true, type: true } },
  tourStops: { select: { performanceStart: true, performanceEnd: true, venue: { select: { name: true } } } },
} as const;
type RunRow = { isTour: boolean; startDate: Date | null; endDate: Date | null; keyDates: { type: string; startDate: Date; endDate: Date | null }[]; performanceSchedule: { weekPattern: number; matineePattern: number; matinee2Pattern: number } | null; performanceOverrides: { date: string; type: string; time?: string | null }[]; tourStops: { performanceStart: Date | null; performanceEnd: Date | null; venue?: { name: string } | null }[] };
const runOf = (p: RunRow): RunInfo => ({ isTour: p.isTour, startDate: p.startDate, endDate: p.endDate, keyDates: p.keyDates, schedule: p.performanceSchedule, overrides: p.performanceOverrides, tourStops: p.tourStops });

/** A production's retainer weeks, Finance's choices applied, and which months are billed. */
export async function retainerOf(productionId: number) {
  const p = await prisma.production.findUnique({ where: { id: productionId }, select: { retainerWeekly: true, venue: true, venueRef: { select: { name: true } }, ...RUN, retainerWeeks: { select: { weekStart: true, charge: true } }, retainerBills: { select: { month: true, invoice: { select: { id: true, number: true, status: true, voidedAt: true } } } } } });
  if (!p) return null;
  const weeks = retainerWeeks(playingDays(runOf(p)), p.retainerWeeks);
  const billed = p.retainerBills.filter(b => live(b.invoice)).map(b => b.month);
  const stops = p.tourStops.map(t => ({ performanceStart: t.performanceStart, performanceEnd: t.performanceEnd, venue: t.venue?.name ?? null }));
  const own = p.isTour ? null : (p.venueRef?.name ?? p.venue ?? null);
  return { weekly: p.retainerWeekly, weeks, billed, bills: p.retainerBills, venueOf: (w: string) => weekVenue(w, stops, own) };
}

/** Everything waiting for Finance, show by show (company limits applied by the caller). */
export async function pmBillingList(opts: { entityIds?: number[] | null } = {}) {
  const today = londonToday();
  const prods = await prisma.production.findMany({
    where: {
      archived: false,
      ...(opts.entityIds ? { entityId: { in: opts.entityIds } } : {}),
      OR: [{ feeStages: { some: {} } }, { retainerWeekly: { gt: 0 } }],
    },
    select: {
      id: true, name: true, entityId: true, pmFee: true, retainerWeekly: true,
      entity: { select: { name: true } }, bdClient: { select: { id: true, name: true } },
      eventRecord: { select: { id: true, feeType: true, fee: true, feeWeekly: true, feeEvery: true } }, // events stage 1.3: event management payments
      feeStages: { orderBy: { sortOrder: "asc" }, select: { id: true, kind: true, label: true, amount: true, dueDate: true, milestone: true, offsetDays: true, invoicedAt: true, paidAt: true, invoice: { select: { id: true, number: true, status: true, voidedAt: true, sentAt: true } } } },
      ...RUN,
      retainerWeeks: { select: { weekStart: true, charge: true } },
      retainerBills: { select: { month: true, invoice: { select: { id: true, number: true, status: true, voidedAt: true } } } },
    },
    orderBy: { name: "asc" },
  });
  // A weekly event management fee is raised as it falls due (events stage 1.3): invoices due more than two
  // weeks ahead are "later", left out of Make the invoices
  const soon = new Date(Date.parse(`${today}T12:00:00Z`) + 14 * 86_400_000).toISOString().slice(0, 10);
  return prods.map(p => {
    const stages = p.feeStages.map(s => ({
      id: s.id, kind: s.kind, later: s.kind === "event" && p.eventRecord?.feeType === "weekly" && !!s.dueDate && s.dueDate.toISOString().slice(0, 10) > soon, label: s.label, amount: s.amount, due: s.dueDate ? s.dueDate.toISOString().slice(0, 10) : null, milestone: s.milestone, milestoneLabel: milestoneLabel(s.milestone), offsetDays: s.offsetDays,
      invoice: live(s.invoice) ? s.invoice : null,
      // Marked invoiced by hand before this (12 Dec 2026): counts as done
      byHand: !live(s.invoice) && !!s.invoicedAt, paidAt: s.paidAt,
    }));
    const weeks = p.retainerWeekly ? retainerWeeks(playingDays(runOf(p)), p.retainerWeeks) : [];
    const billed = p.retainerBills.filter(b => live(b.invoice));
    const months = p.retainerWeekly ? retainerMonths(weeks, billed.map(b => b.month), today).map(m => ({ ...m, label: monthName(m.month), amount: r2(m.weeks.filter(w => w.charge).length * p.retainerWeekly!) })) : [];
    return {
      id: p.id, name: p.name, client: p.bdClient, entity: p.entity?.name ?? null, pmFee: p.pmFee, retainerWeekly: p.retainerWeekly, event: p.eventRecord,
      stages, toInvoice: stages.filter(s => !s.invoice && !s.byHand).length,
      months, billed: billed.map(b => ({ month: b.month, label: monthName(b.month), invoice: b.invoice })),
      upcomingWeeks: weeks.filter(w => w.start.slice(0, 7) > today.slice(0, 7)).length,
    };
  }).filter(p => p.stages.length || p.retainerWeekly);
}

async function showFor(productionId: number) {
  const p = await prisma.production.findUnique({ where: { id: productionId }, select: { id: true, name: true, entityId: true, bdClient: { select: { id: true, name: true, billingName: true } } } });
  if (!p) return { error: "Not found" };
  if (!p.bdClient) return { error: `Give ${p.name} its client first (Edit production › Client)` };
  return { p, client: p.bdClient };
}

/** Draft invoices for a show's fee stages still to invoice (all of them, or those chosen): one each, due on
 *  its milestone, coded 4000. Returns how many were made. */
export async function makeStageInvoices(productionId: number, userId: number | null, stageIds?: number[]) {
  const s = await showFor(productionId);
  if ("error" in s) return s;
  const stages = await prisma.feeStage.findMany({ where: { productionId, ...(stageIds ? { id: { in: stageIds } } : {}), invoicedAt: null }, orderBy: { sortOrder: "asc" }, include: { invoice: { select: { status: true, voidedAt: true } } } });
  const todo = stages.filter(x => !live(x.invoice) && x.amount > 0);
  if (!todo.length) return { error: "Nothing left to invoice" };
  const noDate = todo.find(x => !x.dueDate);
  if (noDate) return { error: `"${noDate.label}" has no date yet: give the production its ${milestoneLabel(noDate.milestone)?.toLowerCase() ?? "date"}, or type one on the stage` };
  let made = 0;
  for (const st of todo) {
    const inv = await prisma.companyInvoice.create({
      data: {
        type: "sales", status: "draft", party: s.client.billingName || s.client.name, clientId: s.client.id, entityId: s.p.entityId,
        production: s.p.name, productionId: s.p.id, description: `${s.p.name}: ${what(st.kind)}, ${st.label}`,
        dueDate: st.dueDate, forWhat: `${st.kind === "event" ? "Event management fee" : "PM fee"} ${st.label}: ${s.p.name}`,
      },
      select: { id: true },
    });
    // One each: if someone else made it a moment ago, this one goes
    const linked = await prisma.feeStage.updateMany({ where: { id: st.id, OR: [{ invoiceId: null }, { invoice: { OR: [{ status: "void" }, { voidedAt: { not: null } }] } }] }, data: { invoiceId: inv.id } });
    if (!linked.count) { await prisma.companyInvoice.delete({ where: { id: inv.id } }); continue; }
    const w = what(st.kind);
    await saveLines(inv.id, [{ description: `${s.p.name}\n${w[0].toUpperCase()}${w.slice(1)}: ${st.label}`, quantity: 1, unitPrice: r2(st.amount), vatRate: 20, nominalCode: st.kind === "event" ? EVENT_FEE_NOMINAL : FEE_NOMINAL }]);
    await logInvoice(inv.id, "created", userId, { detail: `Draft made from ${s.p.name}'s ${st.kind === "event" ? "event management payment" : "PM fee stage"} "${st.label}"` });
    made++;
  }
  return { made };
}

/** One draft invoice for a show's retainer: one month, or several at once ("all": every month still to
 *  bill up to now), a line per charged playing week with its venue, coded 4001 (like INV2944, 15 Dec 2026). */
export async function makeRetainerInvoice(productionId: number, month: string | string[], userId: number | null) {
  const s = await showFor(productionId);
  if ("error" in s) return s;
  const r = await retainerOf(productionId);
  if (!r?.weekly) return { error: "This show has no retainer" };
  const ready = retainerMonths(r.weeks, r.billed, londonToday()).map(m => m.month);
  const asked = month === "all" ? ready : [...new Set(Array.isArray(month) ? month : [month])];
  if (!asked.length) return { error: month === "all" ? "Nothing to bill yet" : "Choose the month" };
  if (asked.some(m => !/^\d{4}-\d{2}$/.test(m))) return { error: "Choose the month" };
  const done = asked.find(m => r.billed.includes(m));
  if (done) return { error: `${monthName(done)} is already invoiced` };
  const months = asked.sort();
  const weeks = r.weeks.filter(w => months.includes(w.start.slice(0, 7)) && w.charge);
  if (!weeks.length) return { error: `No playing weeks to charge in ${monthsName(months)}` };
  const when = monthsName(months);
  const inv = await prisma.companyInvoice.create({
    data: {
      type: "sales", status: "draft", party: s.client.billingName || s.client.name, clientId: s.client.id, entityId: s.p.entityId,
      production: s.p.name, productionId: s.p.id, description: `${s.p.name}: production management retainer, ${when}`,
      forWhat: `PM retainer ${when}: ${s.p.name}`,
    },
    select: { id: true },
  });
  // A month that was invoiced and then voided can be billed again: its old record goes
  await prisma.retainerBill.deleteMany({ where: { productionId, month: { in: months }, invoice: { OR: [{ status: "void" }, { voidedAt: { not: null } }] } } });
  await prisma.retainerBill.createMany({ data: months.map(m => ({ productionId, month: m, weeks: JSON.stringify(weeks.filter(w => w.start.startsWith(m)).map(w => w.start)), invoiceId: inv.id })) });
  for (const m of months) {
    if (await prisma.retainerBill.count({ where: { productionId, month: m, invoice: { status: { not: "void" }, voidedAt: null } } }) > 1) {
      await prisma.companyInvoice.delete({ where: { id: inv.id } }); // two presses at once: the second goes
      return { error: `${monthName(m)} is already invoiced` };
    }
  }
  await saveLines(inv.id, weeks.map(w => ({ description: retainerLine(w.start, r.venueOf(w.start), w.performances), quantity: 1, unitPrice: r2(r.weekly!), vatRate: 20, nominalCode: RETAINER_NOMINAL })));
  await logInvoice(inv.id, "created", userId, { detail: `Draft made from ${s.p.name}'s retainer for ${when}` });
  return { made: 1, invoiceId: inv.id };
}
