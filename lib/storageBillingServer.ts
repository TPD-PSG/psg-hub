// Storage, stage 5 (10 Dec 2026): the billing run against the database. The preview and the send work
// the plan out the same way; the send does it inside one transaction so two clicks can't bill twice.
import { prisma } from "@/lib/prisma";
import { canAccess, parsePerms } from "@/lib/permissions";
import { notify } from "@/lib/clientPortal";
import { logInvoice } from "@/lib/invoiceHistory";
import { depositState, FIRM } from "@/lib/storageBookingCore";
import { storageRates } from "@/lib/storageBookingServer";
import { chargeStands, chargeState, groupCharges, monthBounds, monthLabel, planBooking, RUN_STATUSES, runDueDate, type BookingPlan, type PlannedCharge, type RunBooking } from "@/lib/storageBillingCore";

type Db = Pick<typeof prisma, "storageBooking" | "companyInvoice">;
const INV = { select: { id: true, number: true, status: true, sentAt: true, dueDate: true, netAmount: true, vatAmount: true, paidAmount: true, voidedAt: true } } as const;

/** Every booking the run looks at, with what's already been billed on it. */
async function runBookings(db: Db): Promise<RunBooking[]> {
  const rows = await db.storageBooking.findMany({
    where: { status: { in: RUN_STATUSES } },
    select: {
      id: true, number: true, status: true, billTo: true, startDate: true, endDate: true, minWeeks: true, depositWeeks: true, discountPct: true,
      staffRate: true, unloadStaff: true, depositClearedAt: true, contactName: true,
      client: { select: { id: true, name: true } }, production: { select: { id: true, name: true } },
      spaces: { select: { weeklyRate: true, space: { select: { code: true, kind: true } } }, orderBy: { space: { code: "asc" } } },
      moves: { select: { id: true, direction: true, date: true, staff: true, hours: true, finishedAt: true } },
      chargeLines: { select: { kind: true, periodTo: true, moveId: true, charge: { select: { kind: true, invoice: INV } } } },
    },
    orderBy: { number: "asc" },
  });
  return rows.map(({ chargeLines, ...b }) => {
    const standing = chargeLines.filter(l => chargeStands(l.charge.kind, l.charge.invoice));
    const ends = standing.filter(l => l.kind === "weeks" && l.periodTo).map(l => +l.periodTo!);
    const billedMoves = new Set(standing.map(l => l.moveId).filter((x): x is number => x != null));
    return { ...b, billedTo: ends.length ? new Date(Math.max(...ends)) : null, moves: b.moves.map(m => ({ ...m, billed: billedMoves.has(m.id) })) };
  });
}

/** Clients with a storage invoice (deposit or run) gone past due and not paid. */
async function overdueClients(today: Date) {
  const rows = await prisma.companyInvoice.findMany({
    where: { type: "sales", kind: "invoice", voidedAt: null, status: { notIn: ["paid", "void", "draft"] }, dueDate: { lt: today }, OR: [{ storageDeposit: { isNot: null } }, { storageCharge: { isNot: null } }] },
    select: { clientId: true, party: true, netAmount: true, vatAmount: true, paidAmount: true },
  });
  const owed = rows.filter(r => r.paidAmount < r.netAmount + r.vatAmount - 0.01);
  return { ids: new Set(owed.map(r => r.clientId).filter((x): x is number => x != null)), names: new Set(owed.map(r => r.party.trim().toLowerCase())) };
}

type Overdue = Awaited<ReturnType<typeof overdueClients>>;
async function plan(db: Db, month: string, today: Date, rates: Awaited<ReturnType<typeof storageRates>>, overdue: Overdue) {
  const bookings = await runBookings(db);
  const plans: BookingPlan[] = bookings.map(b => {
    const p = planBooking(b, month, rates);
    if (p.billTo === "client" && (p.clientId ? overdue.ids.has(p.clientId) : overdue.names.has(p.party.trim().toLowerCase()))) p.checks.push("overdue");
    return p;
  });
  return { bookings, plans, charges: groupCharges(plans), rates };
}

/** Everything the billing run page shows for a month. */
export async function runPreview(month: string, today = new Date()) {
  monthBounds(month);
  const { bookings, plans, charges } = await plan(prisma, month, today, await storageRates(), await overdueClients(today));
  const byId = new Map(bookings.map(b => [b.id, b]));
  // Bookings the run says nothing about (a deposit still covering, nothing yet) are shown too
  const rows = plans.filter(p => p.lines.length || p.checks.length || p.billTo !== "client" || ["confirmed", "live", "ending"].includes(byId.get(p.bookingId)!.status))
    .filter(p => byId.get(p.bookingId)!.status !== "ended" || p.lines.length);
  const deposits = bookings.filter(b => b.billTo === "client" && b.depositWeeks > 0 && FIRM.includes(b.status)).map(b => ({
    bookingId: b.id, number: b.number, party: b.client?.name ?? b.contactName ?? "", spaces: b.spaces.map(s => s.space.code).join(", "),
    startDate: new Date(b.startDate).toISOString(), depositWeeks: b.depositWeeks, state: depositState(b, today),
  }));
  const runs = await prisma.storageRun.findMany({
    orderBy: { sentAt: "desc" }, take: 12,
    select: { id: true, month: true, sentAt: true, sentBy: { select: { name: true } }, charges: { select: { id: true, kind: true, party: true, net: true, invoice: INV } } },
  });
  const checks = rows.reduce((n, p) => n + p.checks.length, 0);
  return {
    month, label: monthLabel(month), rows, charges, deposits, checks,
    totals: {
      invoices: charges.filter(c => c.kind === "invoice").length,
      net: charges.reduce((t, c) => t + c.net, 0),
      weekly: rows.reduce((t, p) => t + p.weeksAmount, 0),
      staff: rows.reduce((t, p) => t + p.staffAmount, 0),
      recharge: charges.filter(c => c.kind === "recharge").reduce((t, c) => t + c.net, 0),
    },
    runs: runs.map(r => ({
      id: r.id, month: r.month, label: monthLabel(r.month), sentAt: r.sentAt.toISOString(), by: r.sentBy?.name ?? null,
      charges: r.charges.map(c => ({ id: c.id, kind: c.kind, party: c.party, net: c.net, invoiceId: c.invoice?.id ?? null, number: c.invoice?.number ?? null, state: chargeState(c.kind, c.invoice, today) })),
    })),
  };
}

async function financePeople() {
  const people = await prisma.user.findMany({ where: { role: { in: ["admin", "member"] }, deactivatedAt: null }, select: { id: true, role: true, permissions: true } });
  return people.filter(u => u.role === "admin" || canAccess(parsePerms(u.permissions), "finance", u.role)).map(u => u.id);
}
async function psgEntityId() {
  const e = await prisma.entity.findFirst({ where: { name: { startsWith: "Production Solutions" } }, select: { id: true }, orderBy: { id: "asc" } });
  return e?.id ?? null;
}

export class RunError extends Error {}

/**
 * Send the run: one draft sales invoice per client in Finance (VAT at 20%), one recharge for TWS, all
 * recorded against the bookings' weeks and moves. Nothing to bill: a RunError.
 */
export async function sendRun(month: string, byId: number | null, today = new Date()) {
  monthBounds(month);
  const entityId = await psgEntityId();
  const label = monthLabel(month);
  const due = runDueDate(month, today);
  const [rates, overdue] = await Promise.all([storageRates(), overdueClients(today)]);
  const made = await prisma.$transaction(async tx => {
    // Write first, so a second send waits for this one and then finds the weeks already billed
    const run = await tx.storageRun.create({ data: { month, sentById: byId }, select: { id: true } });
    const { bookings, charges } = await plan(tx as unknown as Db, month, today, rates, overdue);
    if (!charges.length) throw new RunError(`There's nothing to bill up to the end of ${label}`);
    const byBooking = new Map(bookings.map(b => [b.id, b]));
    const out: { charge: PlannedCharge; invoiceId: number | null }[] = [];
    for (const c of charges) {
      let invoiceId: number | null = null;
      if (c.kind === "invoice") {
        const prods = [...new Set(c.lines.map(l => byBooking.get(l.bookingId)?.production?.id).filter((x): x is number => x != null))];
        const prod = prods.length === 1 ? bookings.find(b => b.production?.id === prods[0])!.production : null;
        const inv = await tx.companyInvoice.create({
          data: {
            type: "sales", status: "draft", reference: c.bookings.join(", "), party: c.party, clientId: c.clientId,
            description: `Storage, ${label}: ${c.bookings.join(", ")}`, production: prod?.name ?? null, productionId: prod?.id ?? null,
            netAmount: c.net, vatAmount: Math.round(c.net * 20) / 100, issueDate: null, dueDate: due, entityId,
            forWhat: `Storage billing run, ${label}`, notes: "Storage is billed monthly in advance.",
            lines: { create: c.lines.map((l, i) => ({ description: l.description, quantity: l.quantity, unitPrice: l.unitPrice, vatRate: 20, sortOrder: i })) },
          },
          select: { id: true },
        });
        invoiceId = inv.id;
      }
      await tx.storageCharge.create({
        data: {
          runId: run.id, kind: c.kind, party: c.party, clientId: c.clientId, net: c.net, invoiceId,
          lines: { create: c.lines.map(l => ({ bookingId: l.bookingId, kind: l.kind, description: l.description, periodFrom: l.periodFrom ? new Date(l.periodFrom) : null, periodTo: l.periodTo ? new Date(l.periodTo) : null, quantity: l.quantity, unitPrice: l.unitPrice, amount: l.amount, moveId: l.moveId })) },
        },
      });
      out.push({ charge: c, invoiceId });
    }
    return { runId: run.id, out };
  });
  for (const o of made.out) if (o.invoiceId) await logInvoice(o.invoiceId, "created", byId, { detail: `Draft raised by the storage billing run for ${label}` });
  const inv = made.out.filter(o => o.charge.kind === "invoice");
  const rech = made.out.filter(o => o.charge.kind === "recharge");
  const sum = (xs: typeof made.out) => xs.reduce((t, o) => t + o.charge.net, 0);
  await notify(await financePeople(), {
    title: `Storage billing run: ${label}`,
    body: [inv.length ? `${inv.length} invoice${inv.length === 1 ? "" : "s"} to raise, £${sum(inv).toFixed(2)} + VAT` : null, rech.length ? `TWS recharge £${sum(rech).toFixed(2)} (between the companies, not an invoice)` : null].filter(Boolean).join(" · "),
    link: "/finance", kind: "invoice_due",
  });
  return { runId: made.runId, invoices: inv.length, recharges: rech.length, net: sum(made.out) };
}

/** A booking's run charges, newest first, with where each invoice is now. */
export async function bookingCharges(bookingId: number, today = new Date()) {
  const lines = await prisma.storageChargeLine.findMany({
    where: { bookingId }, orderBy: { id: "desc" },
    select: { id: true, kind: true, description: true, amount: true, periodFrom: true, periodTo: true, charge: { select: { id: true, kind: true, run: { select: { month: true, sentAt: true } }, invoice: INV } } },
  });
  return lines.map(l => ({
    id: l.id, kind: l.kind, description: l.description, amount: l.amount, month: l.charge.run.month, label: monthLabel(l.charge.run.month),
    invoiceId: l.charge.invoice?.id ?? null, number: l.charge.invoice?.number ?? null, state: chargeState(l.charge.kind, l.charge.invoice, today),
  }));
}

// ── The client's login (stage 6, 10 Dec 2026) ─────────────────────────────────────────────────────
/**
 * A client's storage invoices that Finance has issued (a number given): deposits and monthly runs, with
 * where each stands. Drafts still with Finance aren't shown; nor are voided ones.
 */
export async function clientStorageInvoices(clientId: number, today = new Date()) {
  const list = await prisma.companyInvoice.findMany({
    where: { type: "sales", number: { not: null }, voidedAt: null, OR: [{ storageDeposit: { clientId } }, { storageCharge: { clientId } }] },
    select: {
      id: true, number: true, issueDate: true, dueDate: true, netAmount: true, vatAmount: true, paidAmount: true, status: true, sentAt: true, voidedAt: true,
      storageDeposit: { select: { number: true } }, storageCharge: { select: { run: { select: { month: true } } } },
    },
    orderBy: { issueDate: "desc" }, take: 60,
  });
  return list.map(i => {
    const st = chargeState("invoice", i, today);
    return {
      id: i.id, number: i.number, issueDate: i.issueDate, dueDate: i.dueDate, total: Math.round((i.netAmount + i.vatAmount) * 100) / 100,
      what: i.storageDeposit ? `Deposit and unloading · ${i.storageDeposit.number}` : i.storageCharge ? `Storage, ${monthLabel(i.storageCharge.run.month)}` : "Storage",
      state: st === "paid" ? "paid" : st === "overdue" ? "overdue" : "due",
    };
  });
}

/** Is this one of the client's issued storage invoices? (for its PDF) */
export async function clientOwnsStorageInvoice(clientId: number, id: number) {
  return (await prisma.companyInvoice.count({ where: { id, type: "sales", number: { not: null }, voidedAt: null, OR: [{ storageDeposit: { clientId } }, { storageCharge: { clientId } }] } })) > 0;
}
