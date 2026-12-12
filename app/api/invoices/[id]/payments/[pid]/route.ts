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
  const p = await prisma.invoicePayment.findFirst({ where: { id: Number(pid), invoiceId: Number(id) }, select: { amount: true, paidOn: true, sageExportId: true, kind: true, invoice: { select: { type: true, number: true, reference: true, party: true } } } });
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const lock = await closedBlock([p.paidOn], who.admin);
  if (lock.error) return lock.error;
  const reason = String((await req.json().catch(() => ({})) as { reason?: unknown }).reason ?? "").trim().slice(0, 300);
  if ((p.sageExportId || lock.closed) && !reason)
    return NextResponse.json({ needsReason: true, error: `This payment ${p.sageExportId ? "has gone to Sage" : "is in the closed books"}. Why are you taking it off?${p.sageExportId ? " You'll need to remove it in Sage too: it goes on the Sage page's list of things to fix by hand." : ""}` }, { status: 409 });
  const n = await prisma.invoicePayment.deleteMany({ where: { id: Number(pid), invoiceId: Number(id) } });
  if (!n.count || !p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // A Wise line it was matched from goes back on the list to match again (round 5 audit, 13 Dec 2026)
  await prisma.bankLine.updateMany({ where: { paymentId: Number(pid) }, data: { status: "new", invoiceId: null, paymentId: null, byId: null, doneAt: null, auto: false } });
  // A write-off taken off: it's owed again (13 Dec 2026)
  if (p.kind === "write_off") await prisma.companyInvoice.update({ where: { id: Number(id) }, data: { writtenOffAt: null } });
  // A refund taken off: its "record it in Sage" item goes, or if that's been done, Sage needs reversing
  if (p.kind === "refund") {
    const gone = await prisma.sageAdjustment.deleteMany({ where: { invoiceId: Number(id), kind: "manual", doneAt: null, note: { startsWith: `Refund of £${p.amount.toFixed(2)} ` } } });
    if (!gone.count) await prisma.sageAdjustment.create({ data: { invoiceId: Number(id), kind: "manual", reason: reason || null, byId: who.userId,
      note: `The refund of £${p.amount.toFixed(2)} on ${p.invoice.number ?? `HUB${id}`} (${p.invoice.party}) was taken off in the Hub: reverse it in Sage.` } });
  }
  const what = p.kind === "write_off" ? "write-off" : p.kind === "refund" ? "refund" : "payment";
  await logInvoice(Number(id), "payment_removed", who.userId, { detail: `Took off the ${what} of £${p.amount.toFixed(2)} from ${p.paidOn.toISOString().slice(0, 10)}${reason ? `. Why: ${reason}` : ""}` });
  if (p.sageExportId) {
    const ref = p.invoice.type === "sales" ? p.invoice.number : p.invoice.reference;
    await prisma.sageAdjustment.create({ data: { invoiceId: Number(id), kind: "manual", reason: reason || null, byId: who.userId,
      note: `Payment of £${p.amount.toFixed(2)} on ${ref ?? `HUB${id}`} (${p.invoice.party}), ${p.paidOn.toISOString().slice(0, 10)}, was taken off in the Hub: remove or reverse it in Sage.` } });
  }
  return NextResponse.json({ invoice: await settle(Number(id)) });
}
