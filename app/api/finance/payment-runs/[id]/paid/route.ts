// Mark a payment run paid (6 Dec 2026): a bank payment on each of its invoices, dated the pay day.
import { closedBlock } from "@/lib/financeLock";
import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";
import { requireFinanceEditor } from "@/lib/emailedInvoices";
import { loadRun, markPaid } from "@/lib/paymentRuns";
import { sendDueNow } from "@/lib/remittanceSend";

export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // Closed books (round 5 audit, 13 Dec 2026): a run paying on a day in the closed period, admins only
  const run = await prisma.paymentRun.findUnique({ where: { id }, select: { payOn: true } });
  if (run) { const lock = await closedBlock([run.payOn], who.admin); if (lock.error) return lock.error; }
  const r = await markPaid(id, who.userId);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  sendDueNow(); // pay day reached: the remittances go now
  return NextResponse.json({ skipped: r.skipped, run: await loadRun(id) });
}
