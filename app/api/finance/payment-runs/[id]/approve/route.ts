// Approve a payment run (13 Dec 2026): someone other than its maker (unless they can pay alone), within
// their approval limit. The Wise file can only be made, and the run marked paid, once it's approved.
import { NextRequest, NextResponse } from "next/server";
import { requireFinanceEditor } from "@/lib/emailedInvoices";
import { approveRun, loadRun } from "@/lib/paymentRuns";

export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const r = await approveRun(id, { id: who.userId, role: who.admin ? "admin" : "member" });
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(await loadRun(id));
}
