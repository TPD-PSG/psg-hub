// Finance › Projections (14 Dec 2026): rolling 12 months for a company (or the whole group, added up): each
// year's main version, joined across the year end. Sums: lib/projectionsRollingCore.ts.
import { prisma } from "@/lib/prisma";
import { londonToday } from "@/lib/today";
import { MAIN_SELECT, pickMain, projectionCompanies } from "@/lib/projectionsData";
import { weeksInYear } from "@/lib/projectionsPL";
import { addRolling, mondayOf, rolling, type Rolling, type YearSeries } from "@/lib/projectionsRollingCore";
import { gridOf, loadVersion } from "@/lib/projectionsVersion";

async function seriesFor(entityId: number): Promise<YearSeries[]> {
  const ps = await prisma.projection.findMany({ where: { entityId }, orderBy: { yearEnd: "asc" }, select: { id: true, yearEnd: true, ...MAIN_SELECT } });
  const out: YearSeries[] = [];
  for (const p of ps) {
    const top = pickMain(p);
    const v = top ? await loadVersion(top.id) : null;
    if (!v || !top) continue;
    const g = gridOf(v);
    const ye = p.yearEnd.toISOString().slice(0, 10);
    out.push({ yearEnd: ye, label: top.label, followsOn: !!v.followsOn, dates: g.dates, inYear: weeksInYear(g.dates, ye), moneyIn: g.moneyIn, moneyOut: g.moneyOut, closing: g.closing, opening: v.openingBalance });
  }
  return out;
}

export async function rollingFor(entityId: number | "all", today = londonToday()) {
  const from = mondayOf(today);
  const companies = await projectionCompanies();
  if (entityId !== "all") {
    const ys = await seriesFor(entityId);
    return { from, rolling: rolling(ys, from), years: ys.map(y => ({ yearEnd: y.yearEnd, label: y.label })), companies: [] as { name: string; stopsAfter: string | null; lowest: Rolling["lowest"] }[] };
  }
  const each: { name: string; r: Rolling }[] = [];
  for (const c of companies) {
    const ys = await seriesFor(c.id);
    if (ys.length) each.push({ name: c.label, r: rolling(ys, from) });
  }
  return { from, rolling: addRolling(each.map(e => e.r)), years: [], companies: each.map(e => ({ name: e.name, stopsAfter: e.r.stopsAfter, lowest: e.r.lowest })) };
}
