// Gives a sales invoice or credit note the next number in the shared run (6 Dec 2026). No issue date
// yet: today; no due date yet: the issue date plus the client's terms. A credit note counts against
// its invoice from here on. POST
import { flagFollowsInvoice } from "@/lib/flagInvoices";
import { NextRequest, NextResponse } from "next/server";
import { logInvoice } from "@/lib/invoiceHistory";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { invoiceForPdf, issueNumber, OverCredited, settle } from "@/lib/salesInvoices";
import { dueFrom } from "@/lib/invoiceParties";
import { londonToday } from "@/lib/today";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const inv = await prisma.companyInvoice.findUnique({
    where: { id: Number((await params).id) },
    select: { id: true, type: true, kind: true, status: true, number: true, issueDate: true, dueDate: true, netAmount: true, vatAmount: true, creditForId: true, client: { select: { paymentTermsDays: true } }, _count: { select: { lines: true } } },
  });
  if (!inv) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (inv.status === "void") return NextResponse.json({ error: "It's void" }, { status: 409 });
  if (inv.type !== "sales") return NextResponse.json({ error: "Only sales invoices and credit notes get our numbers" }, { status: 400 });
  if (!inv.number && inv.netAmount + inv.vatAmount <= 0) return NextResponse.json({ error: "Put in what it's for and how much first" }, { status: 400 });
  // An invoice goes out with our bank details on it, so they must be in first
  if (!inv.number && inv.kind !== "credit" && !(await invoiceForPdf(inv.id))?.bank)
    return NextResponse.json({ error: "Add the bank details under Finance › Sales › Invoice settings first, so they print on the invoice" }, { status: 400 });
  let number: string;
  try { number = await issueNumber(inv.id); } catch (e) {
    if (e instanceof OverCredited) return NextResponse.json({ error: e.message }, { status: 409 });
    throw e;
  }
  const issueDate = inv.issueDate ?? new Date(londonToday());
  await prisma.companyInvoice.update({
    where: { id: inv.id },
    data: { issueDate, dueDate: inv.kind === "credit" ? null : inv.dueDate ?? dueFrom(issueDate, inv.client?.paymentTermsDays, "sales"), ...(inv.kind === "credit" ? { status: "sent" } : {}) },
  });
  if (inv.creditForId) await settle(inv.creditForId);
  if (!inv.number) {
    await logInvoice(inv.id, "issued", who.userId, { detail: `Given number ${number}` });
    if (inv.creditForId) await logInvoice(inv.creditForId, "credited", who.userId, { detail: `Credit note ${number} issued against it` });
  }
  await flagFollowsInvoice(inv.id, who.userId); // a hire's flag is invoiced (12 Dec 2026)
  return NextResponse.json({ number });
}
