// Replacing TeamTrack, stage 4b part 3 (7 Dec 2026): the self-bill run on the server. Finance picks a
// pay day and sees, for each crew member, the confirmed days up to its cut-off and approved expenses
// not yet paid; then makes the self-bills. Each is an ordinary purchase invoice to the supplier record
// linked to that crew member (made if there isn't one), numbered SB-YY-NNNN, already approved (the
// PM confirming times was the approval), one per person per paying company, so it goes on the usual
// payment run and Wise file. Only people with a current self-billing agreement are billed.
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { readPlan } from "@/lib/crewPlanCore";
import { rateFor } from "@/lib/crewPayCardCore";
import { payDaysBetween, type PayDay } from "@/lib/crewCore";
import { overnightUplift, safeRules, payRules } from "@/lib/crewPay";
import { wording } from "@/lib/crewSelfBill";
import { agreementState, STATE_LABEL } from "@/lib/crewSelfBillCore";
import { selfBill, selfBillRef, type BillDay, type BillExpense, type SelfBillDoc } from "@/lib/selfBillCore";
import { invoiceSettings } from "@/lib/salesInvoices";
import { workedOf } from "@/lib/crewTimesCore";
import { loadRules } from "@/lib/approvalLimits";
import { limitOf } from "@/lib/approvalLimitsCore";
import { askForApproval } from "@/lib/purchaseApproval";

type EntityRefs = { entityId: number | null; hire: { entityId: number } | null; job: { entityId: number | null } | null; production: { entityId: number | null } | null };
/** Which company pays for a booking's work (as planEntity in crewPlans works it out). */
const planEntity = (p: EntityRefs) => p.entityId ?? p.hire?.entityId ?? p.job?.entityId ?? p.production?.entityId ?? null;
const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** The pay day (by the day pay goes out), with its cut-off. */
export async function findPayDay(payDay: string): Promise<PayDay | null> {
  const rules = await payRules();
  const from = new Date(Date.parse(`${payDay}T00:00:00Z`) - 10 * 86_400_000).toISOString().slice(0, 10);
  const to = new Date(Date.parse(`${payDay}T00:00:00Z`) + 10 * 86_400_000).toISOString().slice(0, 10);
  return payDaysBetween(from, to, rules).find(p => p.payDay === payDay) ?? null;
}

/** Everyone's self-bill for a pay day, before anything is made. */
export async function preview(pd: PayDay, fallbackEntityId: number | null) {
  const [w, uplift, safe] = await Promise.all([wording(), overnightUplift(), safeRules()]);
  const [times, expenses, card, waitingDays, entities] = await Promise.all([
    prisma.crewPickTime.findMany({
      where: { status: "confirmed", selfBillId: null, date: { lte: pd.shiftsTo }, pick: { crew: { workerType: "crew" }, plan: { isTemplate: false } } },
      select: { id: true, date: true, call: true, end: true, splitCall: true, splitEnd: true, pick: { select: { id: true, roleId: true, crewId: true, plan: { select: { name: true, content: true, entityId: true, production: { select: { entityId: true } }, hire: { select: { entityId: true } }, job: { select: { entityId: true } } } } } } },
    }),
    prisma.crewExpense.findMany({ where: { status: "approved", selfBillId: null, crewInvoiceId: null, crew: { workerType: "crew" } }, select: { id: true, crewId: true, date: true, kind: true, description: true, amount: true, pick: { select: { plan: { select: { entityId: true, production: { select: { entityId: true } }, hire: { select: { entityId: true } }, job: { select: { entityId: true } } } } } } } }),
    prisma.crewPayRate.findMany({ select: { position: true, dayRate: true, halfDayRate: true, hourRate: true, overtimeAfter: true, overtimeRate: true, minHours: true, notes: true } }),
    // Days worked up to the cut-off whose times aren't confirmed yet: they wait for the next run
    prisma.crewPickTime.count({ where: { status: { in: ["agreed", "queried"] }, date: { lte: pd.shiftsTo }, pick: { crew: { workerType: "crew" } } } }),
    prisma.entity.findMany({ select: { id: true, name: true } }),
  ]);
  const crewIds = [...new Set([...times.map(t => t.pick.crewId!), ...expenses.map(e => e.crewId)])];
  const crew = await prisma.crew.findMany({
    where: { id: { in: crewIds } },
    select: { id: true, name: true, supplierId: true, supplier: { select: { bank: { select: { id: true } } } }, personRates: { select: { position: true, dayRate: true, halfDayRate: true, hourRate: true, notes: true } }, selfBill: { orderBy: { signedAt: "desc" }, take: 1, select: { wordingVersion: true, signedAt: true, vatRegistered: true, vatConfirmedAt: true } } },
    orderBy: { name: "asc" },
  });
  const entityName = (id: number | null) => entities.find(e => e.id === id)?.name ?? "No company";
  const people = crew.map(c => {
    const a = c.selfBill[0] ?? null, ag = agreementState(a, w.version);
    const groups = new Map<number | null, { days: BillDay[]; exps: BillExpense[] }>();
    const at = (id: number | null) => { const k = id ?? fallbackEntityId; if (!groups.has(k)) groups.set(k, { days: [], exps: [] }); return groups.get(k)!; };
    for (const t of times.filter(x => x.pick.crewId === c.id)) {
      const content = readPlan(t.pick.plan.content);
      const role = content.roles.find(r => r.id === t.pick.roleId)?.role ?? "Crew";
      const r = rateFor(role, c.personRates, card);
      at(planEntity(t.pick.plan)).days.push({ timeId: t.id, pickId: t.pick.id, date: t.date, job: t.pick.plan.name, role, worked: workedOf(t), rate: r?.hourRate != null ? { hourRate: r.hourRate, minHours: r.minHours } : null });
    }
    for (const e of expenses.filter(x => x.crewId === c.id)) {
      at(e.pick ? planEntity(e.pick.plan) : null).exps.push({ id: e.id, date: e.date?.toISOString().slice(0, 10) ?? null, kind: e.kind, description: e.description, amount: e.amount });
    }
    const bills = [...groups.entries()].map(([entityId, g]) => ({ entityId, company: entityName(entityId), ...selfBill(g.days, g.exps, !!a?.vatRegistered && !!a.vatConfirmedAt, uplift, safe) })) // VAT only once Finance has confirmed their number (13 Dec 2026).filter(b => b.lines.length || b.noRate.length);
    const problems = [
      ...(ag.canBill ? [] : [`Self-billing agreement: ${STATE_LABEL[ag.state].toLowerCase()}`]),
      ...(c.supplier?.bank ? [] : ["No bank details yet"]),
      ...(bills.some(b => b.entityId == null) ? ["Some work has no paying company"] : []),
    ];
    return { crewId: c.id, name: c.name, agreement: ag.state, canBill: ag.canBill && bills.every(b => b.entityId != null), bank: !!c.supplier?.bank, problems, bills, total: Math.round(bills.reduce((s, b) => s + b.total, 0) * 100) / 100 };
  });
  return { payDay: pd, people, waitingDays, total: Math.round(people.filter(p => p.canBill).reduce((s, p) => s + p.total, 0) * 100) / 100 };
}

async function nextNumber(payDay: string) {
  const prefix = `SB-${payDay.slice(2, 4)}-`;
  const last = await prisma.companyInvoice.findMany({ where: { reference: { startsWith: prefix } }, select: { reference: true } });
  return last.reduce((m, x) => Math.max(m, Number(x.reference!.slice(prefix.length)) || 0), 0) + 1;
}

/** Make the self-bills for everyone who can be billed (or just `crewIds`). */
export async function makeSelfBills(pd: PayDay, userId: number, fallbackEntityId: number | null, crewIds?: number[]) {
  const p = await preview(pd, fallbackEntityId);
  const made: { invoiceId: number; reference: string; crewId: number; name: string; total: number }[] = [];
  let n = await nextNumber(pd.payDay);
  // Approval limits (13 Dec 2026): the times were confirmed by the PMs; whoever makes the run approves
  // each self-bill only up to their own limit, and anything over it waits for someone whose limit covers it
  const runner = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true } });
  const myLimit = runner ? limitOf(await loadRules(), runner) : 0;
  for (const person of p.people.filter(x => x.canBill && (!crewIds || crewIds.includes(x.crewId)))) {
    const c = await prisma.crew.findUnique({ where: { id: person.crewId }, select: { id: true, name: true, email: true, phone: true, supplierId: true, userId: true } });
    if (!c) continue;
    let supplierId = c.supplierId;
    if (!supplierId) {
      const s = await prisma.supplier.create({ data: { name: c.name, category: "contractor", email: c.email, phone: c.phone, notes: "Crew (self-billed): made by the self-bill run" } });
      await prisma.crew.update({ where: { id: c.id }, data: { supplierId: s.id } });
      supplierId = s.id;
    }
    for (const b of person.bills.filter(x => x.lines.length && x.entityId != null)) {
      const reference = selfBillRef(pd.payDay, n++);
      const inv = await prisma.$transaction(async tx => {
        const i = await tx.companyInvoice.create({
          data: {
            type: "purchase", kind: "invoice", reference, party: c.name, supplierId, entityId: b.entityId,
            description: `Self-billed invoice: crew pay to ${day(pd.shiftsTo)}`, netAmount: b.net, vatAmount: b.vat,
            issueDate: new Date(`${pd.payDay}T00:00:00Z`), dueDate: new Date(`${pd.payDay}T00:00:00Z`), status: "received",
            ...(b.total <= myLimit + 0.004
              ? { approval: "approved", approvedById: userId, approvedAt: new Date(), approvalNote: "Self-bill: times confirmed by the PM" }
              : { approval: "waiting", approvalAskedAt: new Date(), approvalNote: "Self-bill: times confirmed by the PM; over the approval limit of whoever made the run" }),
            typedById: userId, forWhat: `Crew self-bill, pay day ${day(pd.payDay)}`,
            lines: { create: b.lines.map((l, i) => ({ description: l.description, quantity: l.quantity, unitPrice: l.unitPrice, vatRate: l.vatRate, sortOrder: i })) },
          },
        });
        const timeIds = b.lines.flatMap(l => (l.timeId ? [l.timeId] : [])), expIds = b.lines.flatMap(l => (l.expenseId ? [l.expenseId] : []));
        // Only what's still unbilled (another run can't take the same day twice)
        const t = await tx.crewPickTime.updateMany({ where: { id: { in: timeIds }, selfBillId: null }, data: { selfBillId: i.id } });
        const e = await tx.crewExpense.updateMany({ where: { id: { in: expIds }, selfBillId: null }, data: { selfBillId: i.id } });
        if (t.count !== timeIds.length || e.count !== expIds.length) throw new Error("Already billed");
        return i;
      }).catch(e => { if (!(e instanceof Error && e.message === "Already billed")) console.error("self-bill", reference, e); return null; });
      if (!inv) continue;
      made.push({ invoiceId: inv.id, reference, crewId: c.id, name: c.name, total: b.total });
      if (inv.approval === "waiting") await askForApproval(inv.id).catch(() => null);
      if (c.userId) await notify([c.userId], { kind: "crew_booking", title: `Your self-billed invoice ${reference}: £${b.total.toFixed(2)}, paid ${day(pd.payDay)}`, body: `${b.days} day${b.days === 1 ? "" : "s"}${b.expenses ? ` and ${b.expenses} expense${b.expenses === 1 ? "" : "s"}` : ""}`, link: "/crew-app/earnings" }).catch(() => null);
    }
  }
  return { made, total: Math.round(made.reduce((s, m) => s + m.total, 0) * 100) / 100 };
}

/** A crew member's own self-bills, for the crew app (newest first). */
export async function mySelfBills(crewId: number) {
  const c = await prisma.crew.findUnique({ where: { id: crewId }, select: { supplierId: true } });
  if (!c?.supplierId) return [];
  const rows = await prisma.companyInvoice.findMany({
    where: { supplierId: c.supplierId, type: "purchase", reference: { startsWith: "SB-" }, status: { not: "void" } },
    orderBy: { issueDate: "desc" }, take: 60,
    select: { id: true, reference: true, issueDate: true, netAmount: true, vatAmount: true, paidAmount: true, status: true, paidAt: true, entity: { select: { name: true } }, lines: { orderBy: { sortOrder: "asc" }, select: { description: true, quantity: true, unitPrice: true, vatRate: true } } },
  });
  return rows.map(r => ({
    id: r.id, reference: r.reference, payDay: r.issueDate?.toISOString().slice(0, 10) ?? null, company: r.entity?.name ?? null,
    net: r.netAmount, vat: r.vatAmount, total: Math.round((r.netAmount + r.vatAmount) * 100) / 100, paid: r.status === "paid", paidAt: r.paidAt?.toISOString() ?? null, lines: r.lines,
  }));
}

/** One self-bill as its PDF prints it (null if it isn't a self-bill, or isn't this crew member's). */
export async function selfBillDoc(invoiceId: number, crewId?: number): Promise<SelfBillDoc | null> {
  const r = await prisma.companyInvoice.findUnique({
    where: { id: invoiceId },
    select: { reference: true, type: true, issueDate: true, netAmount: true, vatAmount: true, status: true, supplierId: true, entity: { select: { name: true } }, lines: { orderBy: { sortOrder: "asc" }, select: { description: true, quantity: true, unitPrice: true, vatRate: true } } },
  });
  if (!r || r.type !== "purchase" || !r.reference?.startsWith("SB-") || !r.supplierId) return null;
  const c = await prisma.crew.findFirst({ where: { supplierId: r.supplierId, ...(crewId ? { id: crewId } : {}) }, select: { id: true, name: true, email: true } });
  if (!c) return null;
  const sig = await prisma.crewSelfBillAgreement.findFirst({ where: { crewId: c.id, ...(r.issueDate ? { signedAt: { lte: new Date(r.issueDate.getTime() + 86_400_000) } } : {}) }, orderBy: { signedAt: "desc" }, select: { vatRegistered: true, vatNumber: true, vatConfirmedAt: true } });
  const { from } = await invoiceSettings();
  return {
    reference: r.reference, payDay: r.issueDate?.toISOString().slice(0, 10) ?? null, company: r.entity?.name ?? null,
    from: { name: c.name, email: c.email, vatNumber: sig?.vatRegistered && sig.vatConfirmedAt ? sig.vatNumber : null },
    to: { name: from.name, address: from.address, vatNumber: from.vatNumber },
    lines: r.lines, net: r.netAmount, vat: r.vatAmount, total: Math.round((r.netAmount + r.vatAmount) * 100) / 100, paid: r.status === "paid",
  };
}

/** The self-bills already made for a pay day. */
export async function madeFor(payDay: string) {
  const rows = await prisma.companyInvoice.findMany({
    where: { type: "purchase", reference: { startsWith: "SB-" }, issueDate: new Date(`${payDay}T00:00:00Z`) },
    orderBy: { reference: "asc" },
    select: { id: true, reference: true, party: true, netAmount: true, vatAmount: true, status: true, entity: { select: { name: true } }, paymentRunItems: { select: { id: true }, take: 1 } },
  });
  return rows.map(r => ({ id: r.id, reference: r.reference!, name: r.party, company: r.entity?.name ?? null, total: Math.round((r.netAmount + r.vatAmount) * 100) / 100, status: r.status, onRun: r.paymentRunItems.length > 0 }));
}
