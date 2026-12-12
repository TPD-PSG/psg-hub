// Finance summary front page (13 Dec 2026): headline figures and what's waiting, with the counts the
// tabs show. Finance staff (view only too).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { headline, vatDue } from "@/lib/financeSummaryCore";
import { lastQuarter } from "@/lib/vatSummaryCore";

export const dynamic = "force-dynamic";

export async function GET() {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const open = { status: { notIn: ["void", "paid", "draft"] } };
  const [sales, bills, bank, emailed, payruns, approvals, drafts, todos] = await Promise.all([
    prisma.companyInvoice.findMany({ where: { type: "sales", kind: "invoice", number: { not: null }, ...open }, select: { netAmount: true, vatAmount: true, paidAmount: true, dueDate: true } }),
    prisma.companyInvoice.findMany({ where: { type: "purchase", kind: "invoice", ...open }, select: { netAmount: true, vatAmount: true, paidAmount: true, dueDate: true } }),
    prisma.bankLine.count({ where: { status: "new" } }),
    prisma.emailedInvoice.count({ where: { status: "waiting" } }),
    prisma.paymentRun.count({ where: { status: "draft" } }),
    prisma.companyInvoice.count({ where: { type: "purchase", approval: "waiting", status: { not: "void" } } }),
    prisma.companyInvoice.count({ where: { type: "sales", status: "draft", recurringId: { not: null } } }),
    prisma.invoiceTodo.count({ where: { done: false } }),
  ]);
  const m = (x: { netAmount: number; vatAmount: number; paidAmount: number; dueDate: Date | null }) => ({ net: x.netAmount, vat: x.vatAmount, paid: x.paidAmount, due: x.dueDate });
  const q = lastQuarter();
  return NextResponse.json({
    ...headline(sales.map(m), bills.map(m), new Date()),
    vat: { from: q.from, to: q.to, due: vatDue(q.to) },
    waiting: { bank, emailed, payruns, approvals, drafts, todos },
  });
}
