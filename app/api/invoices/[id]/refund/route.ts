// Paying money back to a client (13 Dec 2026): when an invoice has had more paid against it than it's
// for (usually a credit note after it was paid), Finance record the refund they've made from the bank.
// POST { amount, paidOn, method?, note? }. Sage's import can't take a refund, so it goes on the Sage
// page's "fix by hand" list.
import { recordPayment, CHANGED } from "@/lib/invoicePayments";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { mayChangeInvoice } from "@/lib/invoiceVoid";
import { logInvoice } from "@/lib/invoiceHistory";
import { settle } from "@/lib/salesInvoices";
import { money, toDate } from "@/lib/parse";
import { closedBlock } from "@/lib/financeLock";
import { fmtMoney } from "@/lib/format";

const r2 = (n: number) => Math.round(n * 100) / 100;
const METHODS = ["bank", "card", "cash", "cheque", "other"];

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ok = await mayChangeInvoice();
  if ("error" in ok) return ok.error;
  const id = Number((await params).id);
  const inv = Number.isInteger(id) && id > 0 ? await prisma.companyInvoice.findUnique({ where: { id }, select: { id: true, type: true, kind: true, status: true, number: true, party: true, netAmount: true, vatAmount: true, paidAmount: true } }) : null;
  if (!inv) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (inv.type !== "sales" || inv.kind === "credit") return NextResponse.json({ error: "Refunds go on the client's invoice" }, { status: 400 });
  const over = r2(inv.paidAmount - (inv.netAmount + inv.vatAmount));
  if (over <= 0) return NextResponse.json({ error: "Nothing has been overpaid on it, so there's nothing to refund" }, { status: 409 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const amount = money(b.amount);
  if (!amount || amount <= 0) return NextResponse.json({ error: "Put in how much was paid back" }, { status: 400 });
  if (amount > over + 0.005) return NextResponse.json({ error: `That's more than the ${fmtMoney(over)} overpaid` }, { status: 400 });
  const paidOn = toDate(b.paidOn) ?? new Date();
  if (paidOn.getTime() > Date.now() + 86400e3) return NextResponse.json({ error: "The refund date can't be in the future" }, { status: 400 });
  const lock = await closedBlock([paidOn], ok.admin);
  if (lock.error) return lock.error;
  const method = typeof b.method === "string" && METHODS.includes(b.method) ? b.method : "bank";
  const note = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 300) : null;
  const refund = await recordPayment(inv.id, inv.paidAmount, { amount, paidOn, method, note, kind: "refund", byId: ok.userId });
  if (!refund) return NextResponse.json({ error: CHANGED }, { status: 409 });
  await prisma.sageAdjustment.create({ data: { invoiceId: inv.id, kind: "manual", reason: note, byId: ok.userId,
    note: `Refund of £${amount.toFixed(2)} paid to ${inv.party} on ${paidOn.toISOString().slice(0, 10)} against ${inv.number ?? `HUB${inv.id}`}: record it in Sage as a customer refund.` } });
  const after = await settle(inv.id);
  await logInvoice(inv.id, "refund", ok.userId, { detail: `Refund of £${amount.toFixed(2)} paid back on ${paidOn.toISOString().slice(0, 10)} (${method})${note ? `: ${note}` : ""}` });
  return NextResponse.json({ refund, invoice: after }, { status: 201 });
}
