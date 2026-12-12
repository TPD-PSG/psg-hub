// One line of money in from Wise (13 Dec 2026). PUT { action: "match", invoiceId } records it as a payment
// on that invoice (it goes to Sage in the next export, like any payment); "ignore" sets it aside (not a
// client payment); "undo" puts it back as new (taking the payment off, if it hasn't gone to Sage).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceEditor } from "@/lib/emailedInvoices";
import { settle } from "@/lib/salesInvoices";
import { logInvoice } from "@/lib/invoiceHistory";
import { closedBlock } from "@/lib/financeLock";

const r2 = (n: number) => Math.round(n * 100) / 100;

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const id = Number((await params).id);
  const line = Number.isInteger(id) && id > 0 ? await prisma.bankLine.findUnique({ where: { id } }) : null;
  if (!line) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => ({})) as { action?: string; invoiceId?: unknown; invoiceNumber?: unknown };

  if (b.action === "ignore") {
    if (line.status !== "new") return NextResponse.json({ error: "It's already been dealt with" }, { status: 409 });
    await prisma.bankLine.update({ where: { id }, data: { status: "ignored", byId: who.userId, doneAt: new Date() } });
    return NextResponse.json({ ok: true });
  }
  if (b.action === "undo") {
    if (line.status === "new") return NextResponse.json({ ok: true });
    if (line.paymentId) {
      const p = await prisma.invoicePayment.findUnique({ where: { id: line.paymentId }, select: { id: true, invoiceId: true, amount: true, sageExportId: true } });
      if (p?.sageExportId) return NextResponse.json({ error: "That payment has gone to Sage: take it off on the invoice instead (it asks why)" }, { status: 409 });
      if (p) {
        await prisma.invoicePayment.delete({ where: { id: p.id } });
        await settle(p.invoiceId);
        await logInvoice(p.invoiceId, "payment_removed", who.userId, { detail: `Took off the payment of £${p.amount.toFixed(2)} from Wise (matched by mistake)` });
      }
    }
    await prisma.bankLine.update({ where: { id }, data: { status: "new", invoiceId: null, paymentId: null, byId: null, doneAt: null } });
    return NextResponse.json({ ok: true });
  }
  if (b.action !== "match") return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  if (line.status !== "new") return NextResponse.json({ error: "It's already been dealt with" }, { status: 409 });
  if (line.currency !== "GBP") return NextResponse.json({ error: `It's in ${line.currency}: record it on the invoice by hand, in pounds` }, { status: 400 });
  const sel = { id: true, type: true, kind: true, status: true, number: true, netAmount: true, vatAmount: true, paidAmount: true } as const;
  // By id (a suggestion), or by the number Finance typed
  const typed = typeof b.invoiceNumber === "string" ? b.invoiceNumber.trim() : "";
  const inv = Number(b.invoiceId) > 0 ? await prisma.companyInvoice.findUnique({ where: { id: Number(b.invoiceId) }, select: sel })
    : typed ? await prisma.companyInvoice.findFirst({ where: { type: "sales", kind: "invoice", number: typed }, select: sel }) : null;
  if (!inv && typed) return NextResponse.json({ error: `No sales invoice numbered ${typed}` }, { status: 404 });
  if (!inv || inv.type !== "sales" || inv.kind === "credit" || !inv.number) return NextResponse.json({ error: "Pick a numbered sales invoice" }, { status: 400 });
  if (inv.status === "void") return NextResponse.json({ error: "That invoice is void" }, { status: 409 });
  const left = r2(inv.netAmount + inv.vatAmount - inv.paidAmount);
  if (line.amount > left + 0.005) return NextResponse.json({ error: `That's £${line.amount.toFixed(2)} but only £${left.toFixed(2)} is left on ${inv.number}: record it on the invoices by hand` }, { status: 400 });
  const lock = await closedBlock([line.date], who.admin);
  if (lock.error) return lock.error;
  const note = `Wise${line.counterparty ? `: ${line.counterparty}` : ""}${line.reference ? ` (${line.reference})` : ""}`.slice(0, 300);
  const pay = await prisma.invoicePayment.create({ data: { invoiceId: inv.id, amount: line.amount, paidOn: line.date, method: "bank", note, byId: who.userId } });
  await prisma.bankLine.update({ where: { id }, data: { status: "matched", invoiceId: inv.id, paymentId: pay.id, byId: who.userId, doneAt: new Date() } });
  await settle(inv.id);
  await logInvoice(inv.id, "payment", who.userId, { detail: `Payment of £${line.amount.toFixed(2)} on ${line.date.toISOString().slice(0, 10)} matched from Wise${line.counterparty ? ` (${line.counterparty})` : ""}` });
  return NextResponse.json({ ok: true, paymentId: pay.id });
}
