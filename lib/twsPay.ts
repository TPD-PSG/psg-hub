// Replacing TeamTrack, TWS stage part d (7 Dec 2026): paying TWS freelancers, kept apart from PSG.
// - Each booking has a pay basis set by a workshop manager: day rate × days worked, or week rate per
//   full week (their TWS rates from the Staff profile).
// - A TWS PO per booking, from the weeks they accepted, raised for TWS and on the build's costs.
// - Each week's days worked are confirmed by the build lead (head of their department) or a workshop
//   manager before they can invoice.
// - In the crew app they "Make invoice" from confirmed days, against the TWS PO. It goes to the
//   workshop managers to approve, then Finance pays it.
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { isWorkshopManager } from "@/lib/workshopCalendar";
import { supplierFor } from "@/lib/freelancerPos";
import { sameLines } from "@/lib/freelancerPoCore";
import { logInvoice } from "@/lib/invoiceHistory";
import { askForApproval } from "@/lib/purchaseApproval";
import { dueFrom } from "@/lib/invoiceParties";
import { payLines, readBasis, VAT_RATE, type PayBasis, type PayWeek } from "@/lib/twsPayCore";
import { workshopWeeks } from "@/lib/workshopDayCore";
import { weekLabel } from "@/lib/twsOfferCore";

const d10 = (d: Date) => d.toISOString().slice(0, 10);
const r2 = (n: number) => Math.round(n * 100) / 100;
const workDaysOf = (monday: string) => workshopWeeks(monday, 1)[0].workDays;

const BOOKING = {
  id: true, jobId: true, department: true, status: true, payBasis: true, offeredById: true,
  profile: { select: { name: true, email: true, crewId: true, dayRate: true, weekRate: true } },
  job: { select: { id: true, number: true, title: true, entityId: true, pmUserId: true, status: true } },
  weeks: { orderBy: { monday: "asc" as const }, select: { id: true, monday: true, days: true, status: true, workedDays: true, confirmedAt: true, invoiceId: true, confirmedBy: { select: { name: true } } } },
} as const;

async function invoicedOn(poId: number) {
  const rows = await prisma.companyInvoice.findMany({ where: { purchaseOrderId: poId, type: "purchase", status: { not: "void" } }, select: { netAmount: true } });
  return r2(rows.reduce((s, r) => s + r.netAmount, 0));
}

/** Bring a booking's TWS PO in line with the weeks they accepted and their pay basis. */
export async function syncTwsPo(bookingId: number) {
  const b = await prisma.buildStaff.findUnique({ where: { id: bookingId }, select: BOOKING });
  if (!b?.profile.crewId || !b.job.entityId) return null;
  const po = await prisma.purchaseOrder.findUnique({ where: { buildStaffId: b.id }, select: { id: true, number: true, status: true, lines: { orderBy: { sortOrder: "asc" }, select: { description: true, quantity: true, unitCost: true } } } });
  const accepted: PayWeek[] = b.job.status === "active" && b.status !== "contacted" ? b.weeks.filter(w => w.status === "accepted").map(w => ({ monday: d10(w.monday), days: w.days, workDays: workDaysOf(d10(w.monday)) })) : [];
  const want = payLines(accepted, (readBasis(b.payBasis) ?? "day") as PayBasis, b.profile);
  const byId = b.offeredById ?? b.job.pmUserId;
  const what = `${b.job.number} ${b.job.title}`;
  if (!want.lines.length) {
    if (po && po.status !== "cancelled" && !(await invoicedOn(po.id))) await prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: "cancelled" } });
    return { po: po?.number ?? null, problem: accepted.length ? want.problem : null };
  }
  const notes = `TWS freelancer PO: ${b.profile.name} on ${what} (${b.payBasis === "week" ? "week rate per full week" : "day rate × days"}). Raised from the weeks they accepted.`;
  const crewLogin = (await prisma.crew.findUnique({ where: { id: b.profile.crewId }, select: { userId: true } }))?.userId ?? null;
  if (!po) {
    const supplierId = await supplierFor(b.profile.crewId, "Freelancer: made by a TWS freelancer PO");
    const { newNumber, retryOnNumberClash } = await import("@/lib/quoteData");
    const made = await retryOnNumberClash(async () => prisma.purchaseOrder.create({
      data: { number: await newNumber("PO"), entityId: b.job.entityId, jobId: b.jobId, supplierId, supplierName: b.profile.name, status: "approved", notes, raisedById: byId, approvedById: byId, approvedAt: new Date(), crewId: b.profile.crewId, buildStaffId: b.id, lines: { create: want.lines.map((l, i) => ({ ...l, sortOrder: i })) } },
      select: { number: true },
    }));
    if (crewLogin) await notify([crewLogin], { kind: "crew_booking", title: `Your TWS purchase order ${made.number}: £${want.total.toFixed(2)} for ${what}`, body: "When your days are confirmed, make your invoice to TWS in the crew app, under Earnings.", link: "/crew-app/earnings" }).catch(() => null);
    return { po: made.number, problem: null };
  }
  if (po.status !== "cancelled" && sameLines(po.lines, want.lines)) return { po: po.number, problem: null };
  if (await invoicedOn(po.id)) {
    if (byId) await notify([byId], { kind: "crew_booking", title: `${b.profile.name}'s weeks on ${what} changed after they invoiced ${po.number}`, body: "The PO hasn't been changed: check their invoice against the new weeks.", link: null }).catch(() => null);
    return { po: po.number, problem: null };
  }
  await prisma.$transaction([
    prisma.purchaseOrderLine.deleteMany({ where: { poId: po.id } }),
    prisma.purchaseOrder.update({ where: { id: po.id }, data: { status: "approved", notes, lines: { create: want.lines.map((l, i) => ({ ...l, sortOrder: i })) } } }),
  ]);
  if (crewLogin) await notify([crewLogin], { kind: "crew_booking", title: `TWS purchase order ${po.number} updated: £${want.total.toFixed(2)} for ${what}`, body: "Your weeks changed, so the PO has too.", link: "/crew-app/earnings" }).catch(() => null);
  return { po: po.number, problem: null };
}
export const syncTwsPoQuietly = (bookingId: number) => syncTwsPo(bookingId).catch(e => { console.error("[TWS PO]", bookingId, e instanceof Error ? e.message : e); return null; });

/** Can this person confirm days on this booking? A workshop manager, or the build lead of its department. */
export async function mayConfirm(user: { userId: number; role: string }, bookingId: number) {
  const b = await prisma.buildStaff.findUnique({ where: { id: bookingId }, select: { jobId: true, department: true, job: { select: { entityId: true } } } });
  if (!b?.job.entityId) return false;
  if (await isWorkshopManager(user.userId, user.role, b.job.entityId)) return true;
  const me = await prisma.user.findUnique({ where: { id: user.userId }, select: { email: true } });
  if (!me?.email) return false;
  return (await prisma.buildStaff.count({ where: { jobId: b.jobId, department: b.department, head: true, profile: { email: me.email.toLowerCase() } } })) > 0;
}

/** Confirm (or correct) the days worked in one accepted week, once it has started and until it's invoiced. */
export async function confirmWeek(bookingId: number, monday: string, days: number, userId: number, todayRaw?: string) {
  const today = todayRaw ?? new Date().toISOString().slice(0, 10);
  const w = await prisma.buildStaffWeek.findFirst({ where: { bookingId, monday: new Date(`${monday}T00:00:00Z`) }, select: { id: true, status: true, invoiceId: true } });
  if (!w) return { error: "That week isn't on their booking", status: 404 };
  if (w.status !== "accepted") return { error: "They didn't take that week", status: 400 };
  if (monday > today) return { error: `${weekLabel(monday)} hasn't started yet`, status: 400 };
  if (w.invoiceId) return { error: "They've already invoiced that week", status: 409 };
  await prisma.buildStaffWeek.update({ where: { id: w.id }, data: { workedDays: days, confirmedById: userId, confirmedAt: new Date() } });
  return { ok: true as const };
}

/** Set a booking's pay basis (workshop managers). Re-raises the PO to match. */
export async function setPayBasis(bookingId: number, basis: PayBasis) {
  await prisma.buildStaff.update({ where: { id: bookingId }, data: { payBasis: basis } });
  return syncTwsPo(bookingId);
}

/** The crew app's TWS earnings: each booking's weeks, confirmed days, PO and what's ready to invoice. Their own TWS rates only. */
export async function myTwsPay(crewId: number) {
  const rows = await prisma.buildStaff.findMany({ where: { profile: { crewId }, weeks: { some: { status: "accepted" } } }, select: BOOKING, orderBy: { startDate: "desc" }, take: 30 });
  const pos = await prisma.purchaseOrder.findMany({ where: { buildStaffId: { in: rows.map(r => r.id) } }, select: { id: true, number: true, status: true, buildStaffId: true, lines: { select: { quantity: true, unitCost: true } } } });
  const invIds = [...new Set(rows.flatMap(r => r.weeks.map(w => w.invoiceId)).filter((x): x is number => !!x))];
  const invs = invIds.length ? await prisma.companyInvoice.findMany({ where: { id: { in: invIds } }, select: { id: true, reference: true, netAmount: true, vatAmount: true, status: true, approval: true, createdAt: true } }) : [];
  return rows.map(r => {
    const basis = (readBasis(r.payBasis) ?? "day") as PayBasis;
    const po = pos.find(p => p.buildStaffId === r.id && p.status !== "cancelled") ?? null;
    const ready = r.weeks.filter(w => w.status === "accepted" && w.workedDays != null && !w.invoiceId);
    const due = payLines(ready.map(w => ({ monday: d10(w.monday), days: w.workedDays!, workDays: workDaysOf(d10(w.monday)) })), basis, r.profile);
    return {
      id: r.id, company: "TWS" as const, job: `${r.job.number} ${r.job.title}`, basis, rates: { dayRate: r.profile.dayRate, weekRate: r.profile.weekRate },
      po: po ? { number: po.number, total: r2(po.lines.reduce((s, l) => s + l.quantity * l.unitCost, 0)) } : null,
      weeks: r.weeks.filter(w => w.status === "accepted").map(w => ({
        monday: d10(w.monday), label: weekLabel(d10(w.monday)), booked: w.days, worked: w.workedDays, confirmedBy: w.confirmedBy?.name ?? null,
        state: w.invoiceId ? "invoiced" : w.workedDays != null ? "confirmed" : "waiting",
      })),
      ready: { weeks: ready.length, lines: due.lines, net: due.total, problem: ready.length ? due.problem : null },
      invoices: invs.filter(i => r.weeks.some(w => w.invoiceId === i.id)).map(i => ({ id: i.id, reference: i.reference, net: i.netAmount, vat: i.vatAmount, sent: i.createdAt.toISOString(), state: i.status === "paid" ? "paid" : i.approval === "approved" ? "approved" : i.approval === "queried" ? "sent back" : "sent" })),
    };
  });
}

/** Make their invoice to TWS from the confirmed weeks not yet invoiced, against the booking's TWS PO. */
export async function makeTwsInvoice(crewId: number, userId: number, bookingId: number, ask: { reference: string; vat: boolean }) {
  const b = await prisma.buildStaff.findFirst({ where: { id: bookingId, profile: { crewId } }, select: BOOKING });
  if (!b || !b.job.entityId) return { error: "Not found", status: 404 };
  const po = await prisma.purchaseOrder.findUnique({ where: { buildStaffId: b.id }, select: { id: true, number: true, status: true, supplierId: true, raisedById: true, lines: { select: { quantity: true, unitCost: true } } } });
  if (!po || po.status === "cancelled") return { error: "There's no TWS purchase order for this booking yet: ask the workshop", status: 409 };
  const ready = b.weeks.filter(w => w.status === "accepted" && w.workedDays != null && !w.invoiceId);
  if (!ready.length) return { error: "No confirmed days to invoice yet: the build lead confirms each week", status: 400 };
  const basis = (readBasis(b.payBasis) ?? "day") as PayBasis;
  const due = payLines(ready.map(w => ({ monday: d10(w.monday), days: w.workedDays!, workDays: workDaysOf(d10(w.monday)) })), basis, b.profile);
  if (due.problem) return { error: due.problem.replace("add it on their Staff profile", "ask the workshop"), status: 409 };
  if (!due.lines.length) return { error: "No days worked to invoice", status: 400 };
  const supplierId = po.supplierId ?? (await supplierFor(crewId, "Freelancer: made by a TWS freelancer invoice"));
  if (await prisma.companyInvoice.count({ where: { type: "purchase", supplierId, reference: ask.reference, status: { not: "void" } } })) return { error: `You've already sent invoice ${ask.reference}`, status: 409 };
  const left = r2(po.lines.reduce((s, l) => s + l.quantity * l.unitCost, 0) - (await invoicedOn(po.id)));
  const vat = ask.vat ? r2(due.total * VAT_RATE) : 0;
  const what = `${b.job.number} ${b.job.title}`;
  const issue = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
  const over = r2(due.total - left);
  const inv = await prisma.companyInvoice.create({
    data: {
      type: "purchase", reference: ask.reference, description: `TWS freelancer invoice: ${b.profile.name} on ${what}`.slice(0, 300), party: b.profile.name,
      supplierId, entityId: b.job.entityId, purchaseOrderId: po.id, jobId: b.jobId, netAmount: due.total, vatAmount: vat, issueDate: issue, dueDate: dueFrom(issue, null), status: "received",
      notes: `Made in the crew app from confirmed days (${ready.map(w => weekLabel(d10(w.monday))).join(", ")}) against ${po.number}.${over > 0 ? ` £${over.toFixed(2)} MORE than is left on the PO (£${left.toFixed(2)}).` : " Within the PO."}\n${due.lines.map(l => `${l.description}: ${l.quantity} × £${l.unitCost.toFixed(2)}`).join("\n")}`,
      approval: "waiting", approverId: po.raisedById ?? b.offeredById ?? b.job.pmUserId ?? null, approveProductionId: null,
      forWhat: `${po.number} · ${b.profile.name} on ${what}`.slice(0, 200),
    },
  });
  await prisma.buildStaffWeek.updateMany({ where: { id: { in: ready.map(w => w.id) } }, data: { invoiceId: inv.id } });
  await prisma.jobCost.create({ data: { jobId: b.jobId, date: issue, description: `${b.profile.name} invoice ${ask.reference} (${po.number})`.slice(0, 300), supplier: b.profile.name, category: "Subcontract", amount: due.total, createdById: userId } }).catch(() => null);
  await logInvoice(inv.id, "created", userId, { detail: `Made by the freelancer in the crew app from confirmed days against ${po.number}` }).catch(() => null);
  await askForApproval(inv.id).catch(e => console.error("[TWS invoice] approval", e instanceof Error ? e.message : e));
  return { invoiceId: inv.id, net: due.total, vat, over: Math.max(0, over) };
}
