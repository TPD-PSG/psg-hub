// Takes a payment off an invoice (entered by mistake), 6 Dec 2026. DELETE
import { NextRequest, NextResponse } from "next/server";
import { logInvoice } from "@/lib/invoiceHistory";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { settle } from "@/lib/salesInvoices";
import { closedBlock } from "@/lib/financeLock";

// Already in Sage, or dated in the closed books (13 Dec 2026): it needs a reason ({ reason } in the body),
// and if it's in Sage it goes on the "fix by hand in Sage" list, as Sage's import can't take a receipt back.
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string; pid: string }> }) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const { id, pid } = await params;
  const p = await prisma.invoicePayment.findFirst({ where: { id: Number(pid), invoiceId: Number(id) }, select: { amount: true, paidOn: true, sageExportId: true, invoice: { select: { type: true, number: true, reference: true, party: true } } } });
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const lock = await closedBlock([p.paidOn], who.admin);
  if (lock.error) return lock.error;
  const reason = String((await req.json().catch(() => ({})) as { reason?: unknown }).reason ?? "").trim().slice(0, 300);
  if ((p.sageExportId || lock.closed) && !reason)
    return NextResponse.json({ needsReason: true, error: `This payment ${p.sageExportId ? "has gone to Sage" : "is in the closed books"}. Why are you taking it off?${p.sageExportId ? " You'll need to remove it in Sage too: it goes on the Sage page's list of things to fix by hand." : ""}` }, { status: 409 });
  const n = await prisma.invoicePayment.deleteMany({ where: { id: Number(pid), invoiceId: Number(id) } });
  if (!n.count || !p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await logInvoice(Number(id), "payment_removed", who.userId, { detail: `Took off the payment of £${p.amount.toFixed(2)} from ${p.paidOn.toISOString().slice(0, 10)}${reason ? `. Why: ${reason}` : ""}` });
  if (p.sageExportId) {
    const ref = p.invoice.type === "sales" ? p.invoice.number : p.invoice.reference;
    await prisma.sageAdjustment.create({ data: { invoiceId: Number(id), kind: "manual", reason: reason || null, byId: who.userId,
      note: `Payment of £${p.amount.toFixed(2)} on ${ref ?? `HUB${id}`} (${p.invoice.party}), ${p.paidOn.toISOString().slice(0, 10)}, was taken off in the Hub: remove or reverse it in Sage.` } });
  }
  return NextResponse.json({ invoice: await settle(Number(id)) });
}
