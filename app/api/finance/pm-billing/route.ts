// Finance › Production Management (12 Dec 2026, Toby): each show's PM fee stages and retainer months still
// to invoice. GET: the list (Finance). POST (Finance editors): { action: "stages", productionId, stageIds? }
// makes the stages' draft invoices; { action: "retainer", productionId, month } makes a month's (month
// "all": every month still to bill, on one invoice);
// { action: "week", productionId, weekStart, charge } charges or skips one week. lib/pmBilling.ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceEditor, requireFinanceStaff } from "@/lib/emailedInvoices";
import { inScope } from "@/lib/companyScope";
import { makeRetainerInvoice, makeStageInvoices, pmBillingList, syncFeeStageDates } from "@/lib/pmBilling";
import { mondayOf } from "@/lib/pmBillingCore";

export const dynamic = "force-dynamic";

export async function GET() {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  // Dates follow the productions (a key date may have moved since)
  const ids = await prisma.feeStage.findMany({ where: { milestone: { not: null }, production: { archived: false } }, select: { productionId: true }, distinct: ["productionId"] });
  for (const { productionId } of ids) await syncFeeStageDates(productionId);
  const shows = await pmBillingList({ entityIds: who.limit });
  // + Add a show's fee (13 Dec 2026): the other live shows, to pick from
  const listed = new Set(shows.map(s => s.id));
  const others = (await prisma.production.findMany({
    where: { archived: false, ...(who.limit ? { entityId: { in: who.limit } } : {}) },
    select: { id: true, name: true }, orderBy: { name: "asc" },
  })).filter(p => !listed.has(p.id));
  return NextResponse.json({ shows, others, viewOnly: who.viewOnly });
}

export async function POST(req: Request) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as { action?: string; productionId?: unknown; stageIds?: unknown; month?: unknown; weekStart?: unknown; charge?: unknown };
  const productionId = Number(b.productionId);
  const p = Number.isInteger(productionId) ? await prisma.production.findUnique({ where: { id: productionId }, select: { entityId: true } }) : null;
  if (!p || !inScope(who.limit, p.entityId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (b.action === "stages") {
    const ids = Array.isArray(b.stageIds) ? b.stageIds.map(Number).filter(Number.isInteger) : undefined;
    await syncFeeStageDates(productionId);
    const r = await makeStageInvoices(productionId, who.userId, ids);
    return NextResponse.json(r, { status: "error" in r ? 400 : 200 });
  }
  if (b.action === "retainer") {
    const r = await makeRetainerInvoice(productionId, Array.isArray(b.month) ? b.month.map(String) : String(b.month ?? ""), who.userId);
    return NextResponse.json(r, { status: "error" in r ? 400 : 200 });
  }
  if (b.action === "week") {
    const w = String(b.weekStart ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(w) || mondayOf(w) !== w) return NextResponse.json({ error: "Choose the week" }, { status: 400 });
    if (b.charge === null) await prisma.retainerWeek.deleteMany({ where: { productionId, weekStart: w } }); // back to the rule
    else await prisma.retainerWeek.upsert({ where: { productionId_weekStart: { productionId, weekStart: w } }, update: { charge: !!b.charge }, create: { productionId, weekStart: w, charge: !!b.charge } });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
