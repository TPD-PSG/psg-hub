// Finance bulk actions on ticked invoices (6 Dec 2026). POST { action, ids: [...] }:
//  - "paid" { paidOn, method? }: a payment of what's left on each unpaid invoice (credit notes skipped)
//  - "approve": supplier invoices waiting for (or queried at) approval, approved by Finance
// Each invoice is done on its own; the answer says how many were done and which were skipped, and why.
import { recordPayment, CHANGED } from "@/lib/invoicePayments";
import { NextRequest, NextResponse } from "next/server";
import { logInvoice } from "@/lib/invoiceHistory";
import { prisma } from "@/lib/prisma";
import { requireFinanceEditor } from "@/lib/emailedInvoices";
import { toDate } from "@/lib/parse";
import { settle } from "@/lib/salesInvoices";
import { approveWithinLimit, okWords } from "@/lib/purchaseApproval";

const METHODS = ["bank", "card", "cheque", "cash", "other"];
const r2 = (n: number) => Math.round(n * 100) / 100;

export async function POST(req: NextRequest) {
  const who = await requireFinanceEditor(); // view-only Finance changes nothing (13 Dec 2026)
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).map(Number).filter(n => Number.isInteger(n) && n > 0))];
  if (!ids.length) return NextResponse.json({ error: "Tick some invoices first" }, { status: 400 });
  if (ids.length > 500) return NextResponse.json({ error: "That's too many at once: 500 at most" }, { status: 400 });
  const invs = await prisma.companyInvoice.findMany({
    where: { id: { in: ids } },
    select: { id: true, type: true, kind: true, status: true, party: true, number: true, reference: true, netAmount: true, vatAmount: true, paidAmount: true, approval: true },
  });
  const name = (i: (typeof invs)[number]) => `${i.party} ${i.number ?? i.reference ?? ""}`.trim();
  const skipped: { id: number; name: string; why: string }[] = [];
  let done = 0;

  if (b.action === "paid") {
    const paidOn = toDate(b.paidOn) ?? new Date();
    if (paidOn.getTime() > Date.now() + 86400e3) return NextResponse.json({ error: "The payment date can't be in the future" }, { status: 400 });
    const method = typeof b.method === "string" && METHODS.includes(b.method) ? b.method : "bank";
    for (const i of invs) {
      if (i.status === "void") { skipped.push({ id: i.id, name: name(i), why: "void" }); continue; }
      if (i.kind === "credit") { skipped.push({ id: i.id, name: name(i), why: "a credit note" }); continue; }
      const left = i.status === "paid" ? 0 : r2(i.netAmount + i.vatAmount - (i.paidAmount ?? 0));
      if (left <= 0) { skipped.push({ id: i.id, name: name(i), why: "already paid" }); continue; }
      if (!(await recordPayment(i.id, i.paidAmount ?? 0, { amount: left, paidOn, method, note: "Marked paid with others", byId: who.userId }))) { skipped.push({ id: i.id, name: name(i), why: "changed by someone else just now" }); continue; }
      await settle(i.id);
      await logInvoice(i.id, "payment", who.userId, { detail: `Marked paid with others: £${left.toFixed(2)} on ${paidOn.toISOString().slice(0, 10)} (${method})` });
      done++;
    }
  } else if (b.action === "approve") {
    for (const i of invs) {
      if (i.status === "void") { skipped.push({ id: i.id, name: name(i), why: "void" }); continue; }
      if (i.type !== "purchase") { skipped.push({ id: i.id, name: name(i), why: "not a supplier invoice" }); continue; }
      if (i.approval === "approved" || !i.approval) { skipped.push({ id: i.id, name: name(i), why: "already approved" }); continue; }
      const r = await approveWithinLimit(i.id, { id: who.userId, role: who.admin ? "admin" : "member" }, "Approved by Finance with others");
      if ("error" in r) { skipped.push({ id: i.id, name: name(i), why: r.error }); continue; }
      await logInvoice(i.id, "approval", who.userId, { detail: r.result === "approved" ? "Approved by Finance with others" : okWords(r.limit) });
      if (r.result === "ok") { skipped.push({ id: i.id, name: name(i), why: "over your approval limit: OK'd, and waiting for someone whose limit covers it" }); continue; }
      done++;
    }
  } else {
    return NextResponse.json({ error: "Pick what to do with them" }, { status: 400 });
  }
  for (const id of ids) if (!invs.some(i => i.id === id)) skipped.push({ id, name: `#${id}`, why: "not found" });
  return NextResponse.json({ done, skipped });
}
