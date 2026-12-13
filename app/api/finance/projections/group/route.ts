// Finance › Projections stage 2 (13 Dec 2026): the whole group for one year — each company's newest
// version, its weekly net cash and running balance, and the group's total, lined up by week.
// 13 Dec 2026: also the group's P&L (by Sage code and month) and balance sheet, added up from each
// company's own, with one line per company beside them (lib/projectionsGroupAccounts.ts).
// 13 Dec 2026: each year's main version; inter-company lines left out of the group's sales and costs (with a
// check that both sides agree); and what group relief could save.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProjections } from "@/lib/projectionsAccess";
import { groupGrid } from "@/lib/projectionsCash";
import { MAIN_SELECT, pickMain, projectionCompanies } from "@/lib/projectionsData";
import { accountsOf, gridOf, loadVersion } from "@/lib/projectionsVersion";
import { groupBS, groupPL, groupRelief, groupSummary, interPairs, type GroupCompany, type InterLine } from "@/lib/projectionsGroupAccounts";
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
    select: { entityId: true, ...MAIN_SELECT },
  });
  const used: { entityId: number; name: string; label: string; versionId: number; grid: ReturnType<typeof gridOf> }[] = [];
  const accounts: GroupCompany[] = [];
  const inter: InterLine[] = [];
  for (const c of companies) {
    const p = projections.find(x => x.entityId === c.id);
    const top = p ? pickMain(p) : undefined;
    const v = top ? await loadVersion(top.id) : null;
    if (v && top) {
      const grid = gridOf(v);
      used.push({ entityId: c.id, name: c.label, label: top.label, versionId: top.id, grid });
      const a = await accountsOf(v, grid);
      // its lines with another group company: out of the group's sales and costs, and checked against the other side
      const tagged = v.lines.filter(l => l.otherEntityId != null);
      let plGroup: GroupCompany["plGroup"];
      if (tagged.length) {
        const vf = { ...v, lines: v.lines.filter(l => l.otherEntityId == null) };
        plGroup = (await accountsOf(vf, gridOf(vf))).pl.all;
        const totals = new Map(grid.lines.map(l => [l.id, l.total]));
        for (const l of tagged) inter.push(l.dir === "out" ? { from: c.id, to: l.otherEntityId!, amount: totals.get(l.id) ?? 0, saidBy: c.id } : { from: l.otherEntityId!, to: c.id, amount: totals.get(l.id) ?? 0, saidBy: c.id });
      }
      accounts.push({ entityId: c.id, name: c.label, label: top.label, versionId: top.id, pl: a.pl.all, bs: a.bs, plGroup });
    }
  }
  const g = groupGrid(used);
  return NextResponse.json({
    yearEnd: ye, dates: g.dates, net: g.net, closing: g.closing, lowest: g.lowest, opening: g.opening,
    companies: g.companies.map(c => { const u = used.find(x => x.entityId === c.entityId)!; return { ...c, label: u.label, versionId: u.versionId }; }),
    pl: groupPL(accounts), bs: groupBS(accounts), summary: groupSummary(accounts),
    inter: interPairs(inter, new Map(companies.map(c => [c.id, c.label]))), relief: groupRelief(accounts),
    nominalNames: Object.fromEntries((await nominalList(true)).map(n => [n.code, n.name])),
    missing: companies.filter(c => !used.some(u => u.entityId === c.id)).map(c => c.label),
  });
}
