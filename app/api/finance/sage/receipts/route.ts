// Payments from a Sage 50 report (13 Dec 2026). POST { receipts: Receipt[], apply: boolean, lines?: number[] }.
// Without apply: what would happen to each. With apply: records the ones marked "record" (or just the
// lines given), as payments that came from Sage, so the Hub never exports them back.
import { recordPayment, CHANGED } from "@/lib/invoicePayments";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceEditor } from "@/lib/emailedInvoices";
import { verdicts, type Receipt } from "@/lib/sageReceiptsCore";
import { settle } from "@/lib/salesInvoices";
import { logInvoice } from "@/lib/invoiceHistory";

export async function POST(req: NextRequest) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as { receipts?: unknown; apply?: unknown; lines?: unknown };
  if (!Array.isArray(b.receipts) || !b.receipts.length) return NextResponse.json({ error: "No receipts found in the file" }, { status: 400 });
  if (b.receipts.length > 5000) return NextResponse.json({ error: "That's more than 5,000 rows: split the report by date" }, { status: 400 });
  const receipts: Receipt[] = b.receipts.flatMap((r: Record<string, unknown>) => {
    const amount = Number(r.amount), date = String(r.date ?? ""), ref = String(r.ref ?? "").trim().slice(0, 60);
    return Number.isFinite(amount) && amount > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date) && ref ? [{ line: Number(r.line) || 0, ref, amount: Math.round(amount * 100) / 100, date, type: String(r.type ?? "") }] : [];
  });
  // Numbered sales invoices whose number appears in the references
  const words = [...new Set(receipts.flatMap(r => [r.ref, ...r.ref.split(/[\s,;/]+/)]).filter(Boolean))];
  const invs = await prisma.companyInvoice.findMany({
    where: { type: "sales", kind: "invoice", number: { in: words } },
    select: { id: true, number: true, party: true, netAmount: true, vatAmount: true, paidAmount: true, status: true, payments: { select: { amount: true, paidOn: true, kind: true } } },
  });
  const list = verdicts(receipts, invs.map(i => ({ id: i.id, number: i.number!, party: i.party, gross: i.netAmount + i.vatAmount, paid: i.paidAmount, status: i.status,
    payments: i.payments.filter(p => p.kind === "payment").map(p => ({ amount: p.amount, paidOn: p.paidOn.toISOString() })) })));
  if (!b.apply) return NextResponse.json({ verdicts: list });

  const only = Array.isArray(b.lines) ? new Set(b.lines.map(Number)) : null;
  const toRecord = list.filter(v => v.status === "record" && v.invoiceId && (!only || only.has(v.line)));
  // "Paid so far" as read above: if someone records one meanwhile (or this is sent twice), it's skipped
  const seen = new Map(invs.map(i => [i.id, i.paidAmount]));
  let recorded = 0;
  for (const v of toRecord) {
    if (!(await recordPayment(v.invoiceId!, seen.get(v.invoiceId!) ?? -1, { amount: v.amount, paidOn: new Date(`${v.date}T12:00:00Z`), method: "bank", note: `From a Sage report (${v.ref})`, fromSage: true, byId: who.userId }))) continue;
    recorded++;
    seen.set(v.invoiceId!, (await settle(v.invoiceId!))?.paidAmount ?? -1);
    await logInvoice(v.invoiceId!, "payment", who.userId, { detail: `Payment of £${v.amount.toFixed(2)} on ${v.date}, read in from a Sage 50 report (Sage has it already)` });
  }
  return NextResponse.json({ recorded, verdicts: list });
}
