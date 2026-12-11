// An inter-company line (stage 2, 11 Dec 2026). DELETE: take a one-off off a draft month, or leave a bill,
// Sage row or ad spend out (kept, so it isn't added again). PATCH { action: "restore" }: put one back
// (stage 3). Lines from a rule change with the rule. Finance editors only.
import { NextRequest, NextResponse } from "next/server";
import { requireFinanceEditor } from "@/lib/emailedInvoices";
import { personName, removeLine, restoreLine } from "@/lib/intercompanyMonths";

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const r = await removeLine(id, await personName(who.userId));
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => ({})) as { action?: unknown };
  if (b.action !== "restore") return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const r = await restoreLine(id, await personName(who.userId));
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true });
}
