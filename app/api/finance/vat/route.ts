// VAT return summary (13 Dec 2026): GET ?from=YYYY-MM-DD&to=YYYY-MM-DD. Finance staff (view only too).
// Sales: numbered, not void, by invoice date. Purchases: not void, by invoice date. Paid expenses by
// their date. Bad debt relief: write-offs with VAT relief, by the day written off.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { lastQuarter, vatBoxes } from "@/lib/vatSummaryCore";

export const dynamic = "force-dynamic";
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const def = lastQuarter();
  const fromS = req.nextUrl.searchParams.get("from") || def.from, toS = req.nextUrl.searchParams.get("to") || def.to;
  if (!DAY.test(fromS) || !DAY.test(toS) || fromS > toS) return NextResponse.json({ error: "Pick a start and end date, start first" }, { status: 400 });
  const from = new Date(`${fromS}T00:00:00Z`), to = new Date(`${toS}T23:59:59.999Z`);
  const inRange = { gte: from, lte: to };
  // Supplier invoices on the same rule as the Sage export (round 5 audit, 13 Dec 2026): approved ones only;
  // those still waiting for approval are shown apart, as Sage hasn't got them yet
  const approved = [{ approval: "approved" }, { approval: null }];
  const [inv, exps, wos, missing, bank, waiting] = await Promise.all([
    prisma.companyInvoice.findMany({ where: { status: { not: "void" }, issueDate: inRange, OR: [{ type: "purchase", OR: approved }, { type: "sales", number: { not: null } }] }, select: { type: true, kind: true, netAmount: true, vatAmount: true } }),
    prisma.productionExpense.findMany({ where: { status: "paid", OR: [{ date: inRange }, { date: null, paidAt: inRange }] }, select: { netAmount: true, vatAmount: true } }),
    prisma.invoicePayment.findMany({ where: { kind: "write_off", vatRelief: true, paidOn: inRange }, select: { amount: true, invoice: { select: { netAmount: true, vatAmount: true } } } }),
    // Sales drafts dated in the period: not counted until numbered
    prisma.companyInvoice.count({ where: { type: "sales", number: null, status: { not: "void" }, issueDate: inRange } }),
    // Wise lines coded straight to the books (13 Dec 2026), unless outside the scope of VAT
    prisma.bankLine.findMany({ where: { status: "coded", currency: "GBP", date: inRange, taxCode: { not: "none" } }, select: { direction: true, amount: true, vat: true } }),
    prisma.companyInvoice.findMany({ where: { type: "purchase", status: { not: "void" }, issueDate: inRange, NOT: { OR: approved } }, select: { kind: true, vatAmount: true } }),
  ]);
  const waitingVat = Math.round(waiting.reduce((t, w) => t + (w.kind === "credit" ? -w.vatAmount : w.vatAmount), 0) * 100) / 100;
  const bankAs = (d: string) => bank.filter(b => (b.direction === "in") === (d === "in")).map(b => ({ net: Math.round((b.amount - (b.vat ?? 0)) * 100) / 100, vat: b.vat ?? 0, credit: false }));
  const map = (t: string) => inv.filter(i => i.type === t).map(i => ({ net: i.netAmount, vat: i.vatAmount, credit: i.kind === "credit" }));
  const boxes = vatBoxes({
    sales: [...map("sales"), ...bankAs("in")], purchases: [...map("purchase"), ...bankAs("out")],
    expenses: exps.map(e => ({ net: e.netAmount, vat: e.vatAmount })),
    reliefs: wos.map(w => { const g = w.invoice.netAmount + w.invoice.vatAmount; return { vat: g > 0 ? w.amount * w.invoice.vatAmount / g : 0 }; }),
  });
  return NextResponse.json({ from: fromS, to: toS, boxes, counts: { sales: map("sales").length, purchases: map("purchase").length, expenses: exps.length, reliefs: wos.length, bankLines: bank.length, draftsNotCounted: missing, awaitingApproval: waiting.length }, awaitingApprovalVat: waitingVat });
}
