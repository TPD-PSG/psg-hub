// Finance › Money in › Production expenses (12 Dec 2026, Toby): each show's costs PSG has paid, to recharge
// to the client. GET: the list (Finance). POST (Finance editors): { action: "invoice", productionId, keys? }
// makes one draft invoice for the show's ready costs (or those chosen, "psg:12" style keys);
// { action: "recharge", productionId, key, recharge } leaves a cost out or puts it back. lib/recharge.ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceEditor, requireFinanceStaff } from "@/lib/emailedInvoices";
import { inScope } from "@/lib/companyScope";
import { makeRechargeInvoice, rechargeList, setRecharge } from "@/lib/recharge";
import { parseKeys } from "@/lib/rechargeCore";

export const dynamic = "force-dynamic";

export async function GET() {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  return NextResponse.json({ shows: await rechargeList({ entityIds: who.limit }), viewOnly: who.viewOnly });
}

export async function POST(req: Request) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as { action?: string; productionId?: unknown; keys?: unknown; key?: unknown; recharge?: unknown };
  const productionId = Number(b.productionId);
  const p = Number.isInteger(productionId) ? await prisma.production.findUnique({ where: { id: productionId }, select: { entityId: true } }) : null;
  if (!p || !inScope(who.limit, p.entityId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (b.action === "invoice") {
    const keys = b.keys === undefined ? null : parseKeys(b.keys);
    if (keys && !keys.length) return NextResponse.json({ error: "Tick the costs to recharge" }, { status: 400 });
    const r = await makeRechargeInvoice(productionId, who.userId, keys);
    return NextResponse.json(r, { status: "error" in r ? 400 : 200 });
  }
  if (b.action === "recharge") {
    const [k] = parseKeys([b.key]) ?? [];
    if (!k) return NextResponse.json({ error: "Choose the cost" }, { status: 400 });
    const ok = await setRecharge(k.kind, k.id, !!b.recharge, productionId);
    return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
