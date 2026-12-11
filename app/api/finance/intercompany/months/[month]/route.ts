// One inter-company month (stage 2, 11 Dec 2026). POST { action: "redraft" }: put the rule lines back
// as today's rules say (a draft only; one-offs and bills stay). Finance editors only.
import { NextRequest, NextResponse } from "next/server";
import { requireFinanceEditor } from "@/lib/emailedInvoices";
import { personName, redraft } from "@/lib/intercompanyMonths";

export async function POST(req: NextRequest, { params }: { params: Promise<{ month: string }> }) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const { month } = await params;
  const b = await req.json().catch(() => ({})) as { action?: unknown };
  if (b.action !== "redraft") return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const r = await redraft(month, await personName(who.userId));
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true });
}
