// One inter-company month. POST { action: "redraft" } (stage 2): put the rule lines back as today's
// rules say (a draft only). Finance editors. Approving is POST /api/intercompany/months/[month].
// Stage 5: { action: "invoiced", psgSalesNo, twsPurchaseNo, twsSalesNo, psgPurchaseNo, contraRef } and
// { action: "paid", note }: Finance editors tick what's been done in Sage and the bank.
import { NextRequest, NextResponse } from "next/server";
import { requireFinanceEditor } from "@/lib/emailedInvoices";
import { markInvoiced, markPaid, personName, redraft } from "@/lib/intercompanyMonths";
import { readPartner } from "@/lib/intercompanyCore";

export async function POST(req: NextRequest, { params }: { params: Promise<{ month: string }> }) {
  const { month } = await params;
  const b = await req.json().catch(() => ({})) as { action?: unknown; note?: unknown } & Record<string, unknown>;
  const partner = readPartner(b.partner); // the pair, default TWS (Apps stage 7)
  if (b.action === "invoiced" || b.action === "paid") {
    const who = await requireFinanceEditor();
    if ("error" in who) return who.error;
    const r = b.action === "invoiced" ? await markInvoiced(month, b, who.userId, partner) : await markPaid(month, b.note, who.userId, partner);
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
    return NextResponse.json(r);
  }
  if (b.action !== "redraft") return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const r = await redraft(month, await personName(who.userId), partner);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true });
}
