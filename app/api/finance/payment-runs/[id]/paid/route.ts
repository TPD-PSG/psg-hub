// Mark a payment run paid (6 Dec 2026): a bank payment on each of its invoices, dated the pay day.
import { NextRequest, NextResponse } from "next/server";
import { requireFinanceEditor } from "@/lib/emailedInvoices";
import { loadRun, markPaid } from "@/lib/paymentRuns";

export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const r = await markPaid(id, who.userId);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ skipped: r.skipped, run: await loadRun(id) });
}
