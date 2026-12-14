// The Clients list's figures (13 Dec 2026): last and next work and missing details for everyone; what they
// owe, what's overdue and this year's and last year's sales for Finance only.
import { prisma } from "@/lib/prisma";
import { debtorItems } from "@/lib/aged";
import { agedByParty } from "@/lib/agedCore";
import { dueOf } from "@/lib/moneyOwed";
import { fyStart, missingOf, paidSummary, salesNet, workAround, type WorkItem, type WorkRef } from "@/lib/clientSummaryCore";

export type ClientSummary = { id: number; last: WorkRef | null; next: WorkRef | null; missing: string[]; overLimit: boolean; owed?: number; overdue?: number; salesThisYear?: number; salesLastYear?: number; creditLimit?: number | null; avgDaysToPay?: number | null; avgDaysLate?: number | null; paidCount?: number };

const r2 = (n: number) => Math.round(n * 100) / 100;

export async function clientSummaries(finance: boolean, today = new Date()): Promise<{ rows: ClientSummary[]; fyStart: string }> {
  const [clients, prods, jobs] = await Promise.all([
    prisma.client.findMany({ select: { id: true, billingEmail: true, billingAddress: true, address: true, accountRef: true, companyNumber: true, creditLimit: true }, take: 20000 }),
    prisma.production.findMany({ where: { bdClientId: { not: null } }, select: { id: true, name: true, startDate: true, endDate: true, bdClientId: true }, take: 20000 }),
    prisma.job.findMany({ where: { clientId: { not: null }, status: { not: "cancelled" } }, select: { id: true, title: true, number: true, startDate: true, endDate: true, clientId: true }, take: 20000 }),
  ]);
  const work = new Map<number, WorkItem[]>();
  for (const p of prods) (work.get(p.bdClientId!) ?? work.set(p.bdClientId!, []).get(p.bdClientId!)!).push({ kind: "production", id: p.id, name: p.name, start: p.startDate, end: p.endDate });
  for (const j of jobs) (work.get(j.clientId!) ?? work.set(j.clientId!, []).get(j.clientId!)!).push({ kind: "job", id: j.id, name: `${j.number} ${j.title}`, start: j.startDate, end: j.endDate });

  const fy = fyStart(today);
  const lastFy = new Date(Date.UTC(fy.getUTCFullYear() - 1, 3, 1));
  const owed = new Map<number, { owed: number; overdue: number }>();
  const sales = new Map<number, { now: number; last: number }>();
  // What they owe: Finance always; everyone else only to tell whether a client is over their credit limit (13 Dec 2026)
  if (finance || clients.some(c => c.creditLimit != null)) {
    for (const p of agedByParty(await debtorItems(), today)) if (p.partyId) owed.set(p.partyId, { owed: p.total, overdue: r2(p.total - p.bands.not_due) });
  }
  if (finance) {
    const invs = await prisma.companyInvoice.findMany({
      where: { type: "sales", clientId: { not: null }, status: { notIn: ["draft", "void"] }, issueDate: { gte: lastFy } },
      select: { clientId: true, kind: true, netAmount: true, issueDate: true }, take: 50000,
    });
    for (const i of invs) {
      const s = sales.get(i.clientId!) ?? { now: 0, last: 0 };
      if (i.issueDate! >= fy) s.now = r2(s.now + salesNet(i)); else s.last = r2(s.last + salesNet(i));
      sales.set(i.clientId!, s);
    }
  }
  // How quickly they pay (14 Dec 2026): invoices paid in full in the last 12 months, by the same rule as the client's page
  const paying = new Map<number, ReturnType<typeof paidSummary>>();
  if (finance) {
    const paid = await prisma.companyInvoice.findMany({
      where: { type: "sales", kind: "invoice", clientId: { not: null }, status: { notIn: ["draft", "void"] }, payments: { some: { paidOn: { gte: new Date(today.getTime() - 366 * 86400000) } } } },
      select: { clientId: true, issueDate: true, createdAt: true, dueDate: true, netAmount: true, vatAmount: true, paidAmount: true, payments: { select: { amount: true, paidOn: true, kind: true } } }, take: 50000,
    });
    const by = new Map<number, Parameters<typeof paidSummary>[0]>();
    for (const i of paid) (by.get(i.clientId!) ?? by.set(i.clientId!, []).get(i.clientId!)!).push({ kind: "invoice", number: null, issueDate: i.issueDate, createdAt: i.createdAt, dueDate: dueOf(i), gross: r2(i.netAmount + i.vatAmount), paidAmount: i.paidAmount, payments: i.payments });
    for (const [id, list] of by) paying.set(id, paidSummary(list, today));
  }
  const rows = clients.map(c => ({
    id: c.id, ...workAround(work.get(c.id) ?? [], today), missing: missingOf(c),
    overLimit: c.creditLimit != null && (owed.get(c.id)?.owed ?? 0) > c.creditLimit + 0.004,
    ...(finance ? { owed: owed.get(c.id)?.owed ?? 0, overdue: owed.get(c.id)?.overdue ?? 0, salesThisYear: sales.get(c.id)?.now ?? 0, salesLastYear: sales.get(c.id)?.last ?? 0, creditLimit: c.creditLimit,
      avgDaysToPay: paying.get(c.id)?.avgDaysToPay ?? null, avgDaysLate: paying.get(c.id)?.avgDaysLate ?? null, paidCount: paying.get(c.id)?.paidCount ?? 0 } : {}),
  }));
  return { rows, fyStart: fy.toISOString() };
}
