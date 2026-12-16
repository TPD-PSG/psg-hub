// Emailed invoices (5 Dec 2026): who may see and file them, and how one is sent to the page.
// Only people with the Finance section (PSG staff) see the waiting list.
import { limitFromPerms } from "@/lib/financeScope";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { FINANCE_VIEW_ONLY_MESSAGE, canAccess, parsePerms } from "@/lib/permissions";
import type { Prisma } from "@prisma/client";
import type { PoOption } from "./invoiceInbox.ts";
import { expectedPay } from "./invoiceInbox.ts";
import { sameSupplier } from "./invoiceMatchCore.ts";

export async function requireFinanceStaff(): Promise<{ userId: number; viewOnly: boolean; admin: boolean; limit: number[] | null } | { error: NextResponse }> {
  const session = await auth();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const u = session.user as { id?: string; role?: string; permissions?: string | null };
  const role = u.role ?? "";
  if (role !== "admin" && role !== "member") return { error: NextResponse.json({ error: "PSG staff only" }, { status: 403 }) };
  if (!canAccess(parsePerms(u.permissions), "finance", role)) return { error: NextResponse.json({ error: "You need the Finance section for this" }, { status: 403 }) };
  // limit: the companies they're limited to (null = all), which every Finance list follows (13 Dec 2026)
  return { userId: Number(u.id), viewOnly: role !== "admin" && !!parsePerms(u.permissions).financeViewOnly, admin: role === "admin", limit: limitFromPerms(role, u.permissions) };
}

/** Finance staff who can change things: not "view only" (6 Dec 2026). */
export async function requireFinanceEditor(): Promise<{ userId: number; admin: boolean; limit: number[] | null } | { error: NextResponse }> {
  const who = await requireFinanceStaff();
  if ("error" in who) return who;
  if (who.viewOnly) return { error: NextResponse.json({ error: FINANCE_VIEW_ONLY_MESSAGE }, { status: 403 }) };
  return { userId: who.userId, admin: who.admin, limit: who.limit };
}

export const INVOICE_SELECT = {
  id: true, mailbox: true, subject: true, fromAddress: true, fromName: true, receivedAt: true, name: true, mime: true, size: true,
  supplier: true, invoiceNumber: true, poNumber: true, issueDate: true, dueDate: true, net: true, vat: true, gross: true, summary: true, readError: true,
  status: true, filedAs: true, filedNote: true, expenseId: true, purchaseOrderId: true, jobCostId: true, companyInvoiceId: true, setAsideReason: true,
  doneAt: true, doneBy: { select: { name: true } }, createdAt: true,
} satisfies Prisma.EmailedInvoiceSelect;

const ymd = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
export function invoiceOut(i: Prisma.EmailedInvoiceGetPayload<{ select: typeof INVOICE_SELECT }>) {
  return { ...i, issueDate: ymd(i.issueDate), dueDate: ymd(i.dueDate), doneBy: i.doneBy?.name ?? null };
}

/** Purchase orders to offer: every PO that isn't cancelled from the last 18 months, with what's been invoiced on each. */
export async function poOptions(): Promise<PoOption[]> {
  const pos = await prisma.purchaseOrder.findMany({
    where: { status: { not: "cancelled" }, createdAt: { gte: new Date(Date.now() - 548 * 86400e3) } },
    select: {
      id: true, number: true, status: true, jobId: true, supplierName: true, supplier: { select: { name: true } }, crewPlanId: true,
      job: { select: { number: true, title: true } }, production: { select: { name: true } }, lines: { select: { quantity: true, unitCost: true } },
      // the expense part (crew expense claims paid on it) isn't on the PO: labour only (11 Dec 2026)
      emailedInvoices: { where: { status: "filed" }, orderBy: { id: "asc" }, select: { id: true, invoiceNumber: true, issueDate: true, receivedAt: true, net: true, gross: true, vat: true, crewExpenses: { select: { amount: true } } } },
      // its share of invoices split across several things (16 Dec 2026)
      invoiceSplits: { where: { emailedInvoice: { status: "filed" } }, orderBy: { id: "asc" }, select: { net: true, emailedInvoice: { select: { id: true, invoiceNumber: true, issueDate: true, receivedAt: true } } } },
    },
    orderBy: { id: "desc" }, take: 1500,
  });
  const r2 = (n: number) => Math.round(n * 100) / 100;
  // What each PO is for (11 Dec 2026): its crew booking's name, its show or its job
  const plans = await prisma.crewPlan.findMany({ where: { id: { in: [...new Set(pos.map(p => p.crewPlanId).filter((x): x is number => !!x))] } }, select: { id: true, name: true } });
  const forLabel = (p: (typeof pos)[number]) =>
    (p.crewPlanId ? plans.find(x => x.id === p.crewPlanId)?.name : null) ?? p.production?.name ?? (p.job ? `${p.job.number} ${p.job.title}` : null);
  return pos.map(p => ({
    id: p.id, number: p.number, status: p.status, jobId: p.jobId, jobLabel: p.job ? `${p.job.number} ${p.job.title}` : null, forLabel: forLabel(p),
    supplier: p.supplier?.name ?? p.supplierName ?? null,
    total: r2(p.lines.reduce((a, l) => a + l.quantity * l.unitCost, 0)),
    invoiced: r2(p.emailedInvoices.reduce((a, i) => a + (i.net ?? (i.gross != null ? i.gross - (i.vat ?? 0) : 0)) - i.crewExpenses.reduce((x, c) => x + c.amount, 0), 0) + p.invoiceSplits.reduce((a, s) => a + s.net, 0)),
    allocations: [...p.emailedInvoices.map(i => {
      const net = r2(i.net ?? (i.gross != null ? i.gross - (i.vat ?? 0) : 0)), expenses = r2(i.crewExpenses.reduce((x, c) => x + c.amount, 0));
      return { id: i.id, invoiceNumber: i.invoiceNumber, date: (i.issueDate ?? i.receivedAt).toISOString().slice(0, 10), net, expenses, onPo: r2(net - expenses) };
    }), ...p.invoiceSplits.map(s => ({ id: s.emailedInvoice.id, invoiceNumber: s.emailedInvoice.invoiceNumber, date: (s.emailedInvoice.issueDate ?? s.emailedInvoice.receivedAt).toISOString().slice(0, 10), net: r2(s.net), expenses: 0, onPo: r2(s.net) }))],
  }));
}

// ── Freelancers (project.invoices@) ──────────────────────────────────────────

/** The freelancer an invoice is from: the sender's email on the crew list, else the name on it. */
export async function findCrew(fromAddress: string | null, ...names: (string | null)[]) {
  const email = fromAddress?.trim().toLowerCase();
  const crew = await prisma.crew.findMany({ select: { id: true, name: true, email: true, company: true } });
  return crew.find(c => email && c.email?.trim().toLowerCase() === email)
    ?? crew.find(c => names.some(n => n && (sameSupplier(n, c.name) || (c.company && sameSupplier(n, c.company)))))
    ?? null;
}

export type Booking = {
  key: string; // offer:<id> | pcrew:<id>
  kind: "hire" | "show";
  label: string; role: string | null; from: string | null; to: string | null;
  expected: number | null; productionId: number | null;
  flag: { id: number; status: string } | null; // hires: their crew pay flag in Rentals & Crew
  // Crew expenses (6 Dec 2026) on this booking not yet matched to an invoice: approved, and still waiting to be checked
  expenses: { approved: number; waiting: number } | null;
};
/** A freelancer's bookings PSG pays for, from four months back to a month ahead, latest first. */
/** `invoiceId`: claims already marked as paid on this invoice still count in its check (11 Dec 2026). */
export async function crewBookings(crewId: number, invoiceId?: number | null): Promise<Booking[]> {
  const from = new Date(Date.now() - 122 * 86400e3), to = new Date(Date.now() + 31 * 86400e3);
  const [offers, places] = await Promise.all([
    prisma.crewOffer.findMany({
      where: { crewId, status: "booked", job: { date: { gte: from, lte: to } } },
      select: {
        id: true, financeFlag: { select: { id: true, status: true } },
        job: { select: { role: true, date: true, payRate: true, payUnit: true, hours: true, runDays: true, productionId: true, production: { select: { name: true } }, hire: { select: { number: true, title: true } } } },
      },
    }),
    prisma.productionCrew.findMany({
      where: { crewId, bookedVia: "psg", crewOffer: null, OR: [{ endDate: { gte: from } }, { endDate: null }] },
      select: { id: true, role: true, startDate: true, endDate: true, dayRate: true, runDays: true, productionId: true, production: { select: { name: true } } },
    }),
  ]);
  const claims = offers.length ? await prisma.crewExpense.findMany({
    where: { crewId, offerId: { in: offers.map(o => o.id) }, OR: [{ crewInvoiceId: null }, ...(invoiceId ? [{ crewInvoiceId: invoiceId }] : [])], status: { in: ["approved", "submitted"] } },
    select: { offerId: true, status: true, amount: true },
  }) : [];
  const claimsFor = (offerId: number) => {
    const mine = claims.filter(c => c.offerId === offerId);
    if (!mine.length) return null;
    const sum = (s: string) => Math.round(mine.filter(c => c.status === s).reduce((a, c) => a + c.amount, 0) * 100) / 100;
    return { approved: sum("approved"), waiting: sum("submitted") };
  };
  const out: Booking[] = [
    ...offers.map(o => ({
      key: `offer:${o.id}`, kind: (o.job.productionId ? "show" : "hire") as Booking["kind"],
      label: o.job.production?.name ?? (o.job.hire ? `${o.job.hire.number} ${o.job.hire.title}` : "Crew job"),
      role: o.job.role, from: ymd(o.job.date), to: null,
      expected: expectedPay(o.job), productionId: o.job.productionId, flag: o.financeFlag, expenses: claimsFor(o.id),
    })),
    ...places.map(p => ({
      key: `pcrew:${p.id}`, kind: "show" as const, label: p.production.name, role: p.role, from: ymd(p.startDate), to: ymd(p.endDate),
      expected: expectedPay(p), productionId: p.productionId, flag: null, expenses: null,
    })),
  ];
  return out.sort((a, b) => (b.from ?? "").localeCompare(a.from ?? ""));
}
