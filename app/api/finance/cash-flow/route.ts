// Cash flow (5 Dec 2026): the forecast by week (13) or month (12), for one company or the whole group.
// Finance only. The start is the bank balance Finance typed in for each company.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { cashFlowLines, latestBalances } from "@/lib/cashFlowData";
import { forecast, periods } from "@/lib/cashFlow";

export async function GET(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const sp = req.nextUrl.searchParams;
  const view = sp.get("view") === "month" ? "month" : "week";
  const e = sp.get("entity");
  const entityId = e && /^\d+$/.test(e) ? Number(e) : null;
  const ps = periods(view);
  const [all, balances, entities, items] = await Promise.all([
    cashFlowLines({ to: ps[ps.length - 1].end }),
    latestBalances(),
    prisma.entity.findMany({ where: { archived: false }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, shortName: true } }),
    prisma.cashFlowItem.findMany({ where: { archived: false, ...(entityId ? { entityId } : {}) }, orderBy: [{ direction: "asc" }, { label: "asc" }], include: { entity: { select: { name: true } } } }),
  ]);
  const lines = entityId ? all.filter(l => l.entityId === entityId) : all;
  const mine = entityId ? balances.filter(b => b.entityId === entityId) : balances.filter(b => entities.some(x => x.id === b.entityId));
  const opening = mine.length ? Math.round(mine.reduce((a, b) => a + b.amount, 0) * 100) / 100 : null;
  const missing = (entityId ? entities.filter(x => x.id === entityId) : entities).filter(x => !balances.some(b => b.entityId === x.id)).map(x => x.name);
  const f = forecast(ps, lines, opening);
  const first = ps[0].start;
  const keyOf = (date: string) => (date < first ? ps[0].key : ps.find(p => date >= p.start && date <= p.end)?.key ?? null);
  return NextResponse.json({
    view, ...f,
    lines: lines.map(l => ({ ...l, period: keyOf(l.date), overdue: l.date < new Date().toISOString().slice(0, 10) })),
    balances: mine.map(b => ({ ...b, asOf: b.asOf.toISOString().slice(0, 10), entity: entities.find(x => x.id === b.entityId)?.name ?? "" })),
    missing, entities, items: items.map(i => ({ ...i, startDate: i.startDate.toISOString().slice(0, 10), endDate: i.endDate?.toISOString().slice(0, 10) ?? null })),
    unassigned: entityId ? 0 : lines.filter(l => l.entityId == null).length,
  });
}
