// Writing off a bad debt (13 Dec 2026, Toby: write off, VAT relief at 6 months). Finance staff who aren't
// view only. POST { reason }: what's left on a numbered sales invoice is settled as written off. The next
// Sage export credits it to the bad debt code; its VAT is reclaimed only once it's 6 months past the later
// of its date and its due date (UK bad debt relief). Before then Sage gets it with no VAT, and the
// "fix by hand in Sage" list says when the VAT relief can be claimed. Taking the write-off off (as a
// payment) puts it back.
import { recordPayment, CHANGED } from "@/lib/invoicePayments";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { mayChangeInvoice } from "@/lib/invoiceVoid";
import { logInvoice } from "@/lib/invoiceHistory";
import { settle } from "@/lib/salesInvoices";
import { vatReliefFrom } from "@/lib/sageCore";
import { fmtDate } from "@/lib/format";

const r2 = (n: number) => Math.round(n * 100) / 100;

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ok = await mayChangeInvoice();
  if ("error" in ok) return ok.error;
  const id = Number((await params).id);
  const inv = Number.isInteger(id) && id > 0 ? await prisma.companyInvoice.findUnique({ where: { id }, select: { id: true, type: true, kind: true, status: true, number: true, party: true, netAmount: true, vatAmount: true, paidAmount: true, issueDate: true, dueDate: true, createdAt: true } }) : null;
  if (!inv) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (inv.type !== "sales" || inv.kind === "credit") return NextResponse.json({ error: "Only a sales invoice can be written off" }, { status: 400 });
  if (!inv.number) return NextResponse.json({ error: "It hasn't got a number yet: delete the draft instead" }, { status: 400 });
  if (inv.status === "void") return NextResponse.json({ error: "It's void" }, { status: 409 });
  const left = r2(inv.netAmount + inv.vatAmount - inv.paidAmount);
  if (left <= 0) return NextResponse.json({ error: "Nothing is left to pay on it" }, { status: 409 });
  const reason = String((await req.json().catch(() => ({})) as { reason?: unknown }).reason ?? "").trim().slice(0, 300);
  if (reason.length < 3) return NextResponse.json({ error: "Say why it's being written off" }, { status: 400 });
  const from = vatReliefFrom(inv.issueDate ?? inv.createdAt, inv.dueDate);
  const now = new Date();
  const relief = !!from && from.getTime() <= now.getTime() && Math.abs(inv.vatAmount) >= 0.005;
  const wrote = await recordPayment(inv.id, inv.paidAmount, { amount: left, paidOn: now, kind: "write_off", vatRelief: relief, note: reason, byId: ok.userId });
  if (!wrote) return NextResponse.json({ error: CHANGED }, { status: 409 });
  await prisma.companyInvoice.update({ where: { id: inv.id }, data: { writtenOffAt: now } });
  const after = await settle(inv.id);
  const vatPart = inv.netAmount + inv.vatAmount > 0 ? r2(left * inv.vatAmount / (inv.netAmount + inv.vatAmount)) : 0;
  let vatNote: string | null = null;
  if (Math.abs(inv.vatAmount) >= 0.005) {
    if (relief) vatNote = `Its VAT (£${vatPart.toFixed(2)}) is reclaimed as bad debt relief in the next Sage export.`;
    else if (from) {
      vatNote = `Its VAT (£${vatPart.toFixed(2)}) can be reclaimed as bad debt relief from ${fmtDate(from)}: that's on the Sage page's list to do by hand then.`;
      await prisma.sageAdjustment.create({ data: { invoiceId: inv.id, kind: "manual", reason, byId: ok.userId,
        note: `From ${fmtDate(from)}: claim VAT bad debt relief of £${vatPart.toFixed(2)} on ${inv.number} (${inv.party}), written off ${fmtDate(now)}. Not before.` } });
    }
  }
  await logInvoice(inv.id, "written_off", ok.userId, { detail: `£${left.toFixed(2)} written off as a bad debt. Why: ${reason}${vatNote ? `. ${vatNote}` : ""}` });
  return NextResponse.json({ invoice: after, vatNote }, { status: 201 });
}
