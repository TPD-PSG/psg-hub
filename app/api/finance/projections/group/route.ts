// Finance › Projections stage 2 (13 Dec 2026): the whole group for one year — each company's newest
// version, its weekly net cash and running balance, and the group's total, lined up by week.
// 13 Dec 2026: also the group's P&L (by Sage code and month) and balance sheet, added up from each
// company's own, with one line per company beside them (lib/projectionsGroupAccounts.ts).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProjections } from "@/lib/projectionsAccess";
import { groupGrid } from "@/lib/projectionsCash";
import { projectionCompanies } from "@/lib/projectionsData";
import { accountsOf, gridOf, loadVersion } from "@/lib/projectionsVersion";
import { groupBS, groupPL, groupSummary, type GroupCompany } from "@/lib/projectionsGroupAccounts";
import { nominalList } from "@/lib/nominalCodes";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const who = await requireProjections();
  if ("error" in who) return who.error;
  const ye = req.nextUrl.searchParams.get("yearEnd") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ye)) return NextResponse.json({ error: "Choose a year" }, { status: 400 });
  const companies = await projectionCompanies();
  const projections = await prisma.projection.findMany({
    where: { yearEnd: new Date(`${ye}T00:00:00Z`), entityId: { in: companies.map(c => c.id) } },
    select: { entityId: true, versions: { orderBy: { number: "desc" }, take: 1, select: { id: true, label: true } } },
  });
  const used: { entityId: number; name: string; label: string; versionId: number; grid: ReturnType<typeof gridOf> }[] = [];
  const accounts: GroupCompany[] = [];
  for (const c of companies) {
    const p = projections.find(x => x.entityId === c.id);
    const top = p?.versions[0];
    const v = top ? await loadVersion(top.id) : null;
    if (v && top) {
      const grid = gridOf(v);
      used.push({ entityId: c.id, name: c.label, label: top.label, versionId: top.id, grid });
      const a = await accountsOf(v, grid);
      accounts.push({ entityId: c.id, name: c.label, label: top.label, versionId: top.id, pl: a.pl.all, bs: a.bs });
    }
  }
  const g = groupGrid(used);
  return NextResponse.json({
    yearEnd: ye, dates: g.dates, net: g.net, closing: g.closing, lowest: g.lowest, opening: g.opening,
    companies: g.companies.map(c => { const u = used.find(x => x.entityId === c.entityId)!; return { ...c, label: u.label, versionId: u.versionId }; }),
    pl: groupPL(accounts), bs: groupBS(accounts), summary: groupSummary(accounts),
    nominalNames: Object.fromEntries((await nominalList(true)).map(n => [n.code, n.name])),
    missing: companies.filter(c => !used.some(u => u.entityId === c.id)).map(c => c.label),
  });
}
