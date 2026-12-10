// Cash flow (5 Dec 2026): the forecast by week (13) or month (12), for one company or the whole group.
// Finance only. The start is the bank balance Finance typed in for each bank account; companies that use
// another's bank account (6 Dec 2026) are shown together with it.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { cashFlowLines, latestBalances } from "@/lib/cashFlowData";
import { bankAccounts, bankOf, forecast, periods } from "@/lib/cashFlow";
import { londonToday } from "@/lib/today";

export async function GET(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const sp = req.nextUrl.searchParams;
  const view = sp.get("view") === "month" ? "month" : "week";
  const e = sp.get("entity");
  const entityId = e && /^\d+$/.test(e) ? Number(e) : null;
  // ?company= one company on its own: its own money in and out, but no balance when it shares a bank account
  const c = sp.get("company");
  const companyId = c && /^\d+$/.test(c) ? Number(c) : null;
  const ps = periods(view);
  const [all, balances, entities, items] = await Promise.all([
    cashFlowLines({ to: ps[ps.length - 1].end }),
    latestBalances(),
    prisma.entity.findMany({ where: { archived: false }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, shortName: true, bankWithId: true } }),
    prisma.cashFlowItem.findMany({ where: { archived: false }, orderBy: [{ direction: "asc" }, { label: "asc" }], include: { entity: { select: { name: true } } } }),
  ]);
  // One company picked: its whole bank account (every company that uses it)
  const banks = bankAccounts(entities);
  const pick = companyId ?? entityId;
  const bank = pick ? banks.find(b => b.id === bankOf(entities, pick)) ?? null : null;
  const company = companyId && bank && bank.memberIds.length > 1 ? companyId : null; // a company alone in its bank is just its bank
  const inScope = (id: number | null) => company ? id === company : !bank || (id != null && bank.memberIds.includes(id));
  const lines = all.filter(l => inScope(l.entityId));
  // A balance counts for the bank account its company uses: the latest one for each account
  const latest = new Map<number, (typeof balances)[number]>();
  for (const b of balances) {
    if (!entities.some(x => x.id === b.entityId)) continue;
    const k = bankOf(entities, b.entityId), cur = latest.get(k);
    if (!cur || b.asOf > cur.asOf || (+b.asOf === +cur.asOf && b.id > cur.id)) latest.set(k, b);
  }
  const shown = (bank ? [bank] : banks);
  const mine = company ? [] : shown.flatMap(k => { const b = latest.get(k.id); return b ? [{ ...b, bankId: k.id }] : []; });
  const opening = mine.length ? Math.round(mine.reduce((a, b) => a + b.amount, 0) * 100) / 100 : null;
  const missing = company ? [] : shown.filter(k => !latest.has(k.id)).map(k => k.label);
  const f = forecast(ps, lines, opening);
  const first = ps[0].start;
  const keyOf = (date: string) => (date < first ? ps[0].key : ps.find(p => date >= p.start && date <= p.end)?.key ?? null);
  return NextResponse.json({
    view, ...f,
    lines: lines.map(l => ({ ...l, period: keyOf(l.date), overdue: l.date < londonToday() })),
    balances: mine.map(b => ({ ...b, asOf: b.asOf.toISOString().slice(0, 10), entity: banks.find(k => k.id === b.bankId)?.label ?? "" })),
    missing, entities, banks, bank: bank?.id ?? null, company, items: items.filter(i => inScope(i.entityId)).map(i => ({ ...i, startDate: i.startDate.toISOString().slice(0, 10), endDate: i.endDate?.toISOString().slice(0, 10) ?? null })),
    unassigned: entityId ? 0 : lines.filter(l => l.entityId == null).length,
  });
}
