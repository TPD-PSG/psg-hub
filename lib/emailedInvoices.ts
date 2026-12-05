// Emailed invoices (5 Dec 2026): who may see and file them, and how one is sent to the page.
// Only people with the Finance section (PSG staff) see the waiting list.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { canAccess, parsePerms } from "@/lib/permissions";
import type { Prisma } from "@prisma/client";
import type { PoOption } from "./invoiceInbox.ts";

export async function requireFinanceStaff(): Promise<{ userId: number } | { error: NextResponse }> {
  const session = await auth();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const u = session.user as { id?: string; role?: string; permissions?: string | null };
  const role = u.role ?? "";
  if (role !== "admin" && role !== "member") return { error: NextResponse.json({ error: "PSG staff only" }, { status: 403 }) };
  if (!canAccess(parsePerms(u.permissions), "finance", role)) return { error: NextResponse.json({ error: "You need the Finance section for this" }, { status: 403 }) };
  return { userId: Number(u.id) };
}

export const INVOICE_SELECT = {
  id: true, mailbox: true, subject: true, fromAddress: true, fromName: true, receivedAt: true, name: true, mime: true, size: true,
  supplier: true, invoiceNumber: true, poNumber: true, issueDate: true, dueDate: true, net: true, vat: true, gross: true, summary: true, readError: true,
  status: true, filedAs: true, filedNote: true, expenseId: true, purchaseOrderId: true, jobCostId: true, companyInvoiceId: true, setAsideReason: true,
  doneAt: true, doneBy: { select: { name: true } }, createdAt: true,
} satisfies Prisma.EmailedInvoiceSelect;

const ymd = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
export function invoiceOut(i: Prisma.EmailedInvoiceGetPayload<{ select: typeof INVOICE_SELECT }>) {
  return { ...i, issueDate: ymd(i.issueDate), dueDate: ymd(i.dueDate), doneBy: i.doneBy?.name ?? null };
}

/** Purchase orders to offer: every PO that isn't cancelled from the last 18 months, with what's been invoiced on each. */
export async function poOptions(): Promise<PoOption[]> {
  const pos = await prisma.purchaseOrder.findMany({
    where: { status: { not: "cancelled" }, createdAt: { gte: new Date(Date.now() - 548 * 86400e3) } },
    select: {
      id: true, number: true, status: true, jobId: true, supplierName: true, supplier: { select: { name: true } },
      job: { select: { number: true, title: true } }, lines: { select: { quantity: true, unitCost: true } },
      emailedInvoices: { where: { status: "filed" }, select: { net: true, gross: true, vat: true } },
    },
    orderBy: { id: "desc" }, take: 1500,
  });
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return pos.map(p => ({
    id: p.id, number: p.number, status: p.status, jobId: p.jobId, jobLabel: p.job ? `${p.job.number} ${p.job.title}` : null,
    supplier: p.supplier?.name ?? p.supplierName ?? null,
    total: r2(p.lines.reduce((a, l) => a + l.quantity * l.unitCost, 0)),
    invoiced: r2(p.emailedInvoices.reduce((a, i) => a + (i.net ?? (i.gross != null ? i.gross - (i.vat ?? 0) : 0)), 0)),
  }));
}
