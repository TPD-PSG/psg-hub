// Money owed: mark an invoice or PM fee stage paid (on the day given, else today). Finance only.
import { closedBlock } from "@/lib/financeLock";
import { recordPayment, CHANGED } from "@/lib/invoicePayments";
import { NextRequest, NextResponse } from "next/server";
import { logInvoice } from "@/lib/invoiceHistory";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { parseOwedKey } from "@/lib/moneyOwed";
import { toDate } from "@/lib/parse";
import { settle } from "@/lib/salesInvoices";

export async function POST(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const k = parseOwedKey(b.key);
  if (!k) return NextResponse.json({ error: "Which invoice?" }, { status: 400 });
  const when = (typeof b.date === "string" && b.date ? toDate(b.date) : null) ?? new Date();
  if (when.getTime() > Date.now() + 86400e3) return NextResponse.json({ error: "It can't be paid in the future" }, { status: 400 });
  // Closed books (round 5 audit, 13 Dec 2026): a date in the closed period is admins only
  const lock = await closedBlock([when], who.admin);
  if (lock.error) return lock.error;
  let n = { count: 0 };
  if (k.kind === "inv") {
    // A payment for what's left on it (6 Dec 2026), so part payments and credit notes add up
    const inv = await prisma.companyInvoice.findFirst({ where: { id: k.id, type: "sales", status: { notIn: ["paid", "void"] } }, select: { id: true, netAmount: true, vatAmount: true, paidAmount: true } });
    const left = inv ? Math.round((inv.netAmount + inv.vatAmount - inv.paidAmount) * 100) / 100 : 0;
    if (inv) {
      if (left > 0 && !(await recordPayment(inv.id, inv.paidAmount, { amount: left, paidOn: when, note: "Marked paid from Money owed", byId: who.userId }))) return NextResponse.json({ error: CHANGED }, { status: 409 });
      await settle(inv.id);
      await logInvoice(inv.id, "payment", who.userId, { detail: `Marked paid from Money owed: £${left.toFixed(2)} on ${when.toISOString().slice(0, 10)}` });
      n = { count: 1 };
    }
  } else n = await prisma.feeStage.updateMany({ where: { id: k.id, paidAt: null }, data: { paidAt: when } });
  if (!n.count) return NextResponse.json({ error: "It's already paid, or it's gone" }, { status: 409 });
  await prisma.moneyChase.create({ data: { key: `${k.kind}:${k.id}`, kind: "note", text: `Marked paid (${when.toISOString().slice(0, 10)})`, byId: who.userId } });
  return NextResponse.json({ ok: true });
}
