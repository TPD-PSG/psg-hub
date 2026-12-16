// Finance › Projections: the whole group for one year (moved out of the group route on 14 Dec 2026 so the
// quarter's group review pack uses the same figures) — each company's main version, its weekly cash, the
// group's P&L and balance sheet, inter-company checks and group relief.
import { prisma } from "@/lib/prisma";
import { groupGrid } from "@/lib/projectionsCash";
import { MAIN_SELECT, pickMain, projectionCompanies } from "@/lib/projectionsData";
import { accountsOf, gridOf, loadVersion, staffRowsOf } from "@/lib/projectionsVersion";
import { groupBS, groupPL, groupRelief, groupSummary, interPairs, type GroupCompany, type InterLine } from "@/lib/projectionsGroupAccounts";
import { nominalNames } from "@/lib/nominalCodes";

export async function groupYear(ye: string) {
  const companies = await projectionCompanies();
  const projections = await prisma.projection.findMany({
    where: { yearEnd: new Date(`${ye}T00:00:00Z`), entityId: { in: companies.map(c => c.id) } },
    select: { entityId: true, ...MAIN_SELECT },
  });
  const used: { entityId: number; name: string; label: string; versionId: number; grid: ReturnType<typeof gridOf> }[] = [];
  const accounts: GroupCompany[] = [];
  // employees at the start and end of the year (16 Dec 2026, Toby): the staff plan's people this company employs,
  // paid in April (the first month) and in March (the last); anyone employed by another group company counts there
  const heads = new Map<number, { start: number; end: number }>();
  const inter: InterLine[] = [];
  for (const c of companies) {
    const p = projections.find(x => x.entityId === c.id);
    const top = p ? pickMain(p) : undefined;
    const v = top ? await loadVersion(top.id) : null;
    if (v && top) {
      const grid = gridOf(v);
      used.push({ entityId: c.id, name: c.label, label: top.label, versionId: top.id, grid });
      const ppl = staffRowsOf(v).filter(r => r.counted);
      heads.set(c.id, { start: ppl.filter(r => r.months[0]).length, end: ppl.filter(r => r.months[11]).length });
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
  return {
    yearEnd: ye, dates: g.dates, net: g.net, moneyIn: g.moneyIn, moneyOut: g.moneyOut, closing: g.closing, lowest: g.lowest, opening: g.opening,
    companies: g.companies.map(c => { const u = used.find(x => x.entityId === c.entityId)!; return { ...c, label: u.label, versionId: u.versionId, employees: heads.get(c.entityId) ?? { start: 0, end: 0 } }; }),
    employees: { start: [...heads.values()].reduce((t, h) => t + h.start, 0), end: [...heads.values()].reduce((t, h) => t + h.end, 0) },
    pl: groupPL(accounts), bs: groupBS(accounts), summary: groupSummary(accounts),
    inter: interPairs(inter, new Map(companies.map(c => [c.id, c.label]))), relief: groupRelief(accounts),
    nominalNames: Object.fromEntries(await nominalNames()),
    missing: companies.filter(c => !used.some(u => u.entityId === c.id)).map(c => c.label),
  };
}
export type GroupYear = Awaited<ReturnType<typeof groupYear>>;
