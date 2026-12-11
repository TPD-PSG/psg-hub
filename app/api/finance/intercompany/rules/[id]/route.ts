// One inter-company rule (stage 1, 11 Dec 2026). PATCH: change it (the change is dated and logged).
// DELETE: remove it (kept, archived, for months already drafted). Finance editors only.
import { NextRequest, NextResponse } from "next/server";
import { requireFinanceEditor } from "@/lib/emailedInvoices";
import { removeRule, updateRule } from "@/lib/intercompany";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const r = await updateRule(id, b, who.userId);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: "status" in r ? r.status : 400 });
  return NextResponse.json(r.rule);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const r = await removeRule(id, who.userId);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true });
}
