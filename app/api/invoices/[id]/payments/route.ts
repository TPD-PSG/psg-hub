// A payment against a sales or purchase invoice, part or whole (6 Dec 2026).
// POST { amount, paidOn, method?, note? }. It can't be more than what's left.
import { recordPayment, CHANGED } from "@/lib/invoicePayments";
import { NextRequest, NextResponse } from "next/server";
import { logInvoice } from "@/lib/invoiceHistory";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { money, toDate } from "@/lib/parse";
import { settle } from "@/lib/salesInvoices";
import { fmtMoney } from "@/lib/format";
import { closedBlock } from "@/lib/financeLock";

const METHODS = ["bank", "card", "cash", "cheque", "other"];

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const inv = await prisma.companyInvoice.findUnique({ where: { id: Number((await params).id) }, select: { id: true, kind: true, status: true, netAmount: true, vatAmount: true, paidAmount: true } });
  if (!inv) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (inv.status === "void") return NextResponse.json({ error: "It's void, so it can't take payments" }, { status: 409 });
  if (inv.kind === "credit") return NextResponse.json({ error: "Payments go on the invoice, not the credit note" }, { status: 400 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const amount = money(b.amount);
  if (!amount || amount <= 0) return NextResponse.json({ error: "Put in how much was paid" }, { status: 400 });
  const left = Math.round((inv.netAmount + inv.vatAmount - inv.paidAmount) * 100) / 100;
  if (inv.status === "paid" || left <= 0) return NextResponse.json({ error: "It's already paid in full" }, { status: 409 });
  if (amount > left + 0.005) return NextResponse.json({ error: `That's more than the ${fmtMoney(left)} left to pay` }, { status: 400 });
  const paidOn = toDate(b.paidOn) ?? new Date();
  if (paidOn.getTime() > Date.now() + 86400e3) return NextResponse.json({ error: "The payment date can't be in the future" }, { status: 400 });
  const lock = await closedBlock([paidOn], who.admin); // a payment dated in the closed books: admins only (13 Dec 2026)
  if (lock.error) return lock.error;
  const method = typeof b.method === "string" && METHODS.includes(b.method) ? b.method : null;
  const note = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 300) : null;
  const payment = await recordPayment(inv.id, inv.paidAmount, { amount, paidOn, method, note, byId: who.userId });
  if (!payment) return NextResponse.json({ error: CHANGED }, { status: 409 });
  const after = await settle(inv.id);
  await logInvoice(inv.id, "payment", who.userId, { detail: `Payment of £${amount.toFixed(2)} on ${paidOn.toISOString().slice(0, 10)}${method ? ` (${method})` : ""}${note ? `: ${note}` : ""}` });
  return NextResponse.json({ payment, invoice: after }, { status: 201 });
}
