// Finance › Projections (13 Dec 2026, Toby: "do all of them"): several years at a glance for one company:
// each year's main version side by side (cash, money in and out, lowest point, profit, tax, balance sheet).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProjections } from "@/lib/projectionsAccess";
import { MAIN_SELECT, pickMain } from "@/lib/projectionsData";
import { accountsOf, gridOf, loadVersion } from "@/lib/projectionsVersion";

export const dynamic = "force-dynamic";
const p2 = (n: number) => Math.round(n * 100) / 100;
const sum = (a: number[]) => p2(a.reduce((x, y) => x + y, 0));

export async function GET(req: NextRequest) {
  const who = await requireProjections();
  if ("error" in who) return who.error;
  const entityId = Number(req.nextUrl.searchParams.get("entityId"));
  if (!Number.isInteger(entityId) || entityId <= 0) return NextResponse.json({ error: "Choose a company" }, { status: 400 });
  const ps = await prisma.projection.findMany({ where: { entityId }, orderBy: { yearEnd: "asc" }, select: { id: true, yearEnd: true, startSource: true, ...MAIN_SELECT } });
  const years = [];
  for (const p of ps) {
    const top = pickMain(p);
    const v = top ? await loadVersion(top.id) : null;
    if (!v) continue;
    const grid = gridOf(v);
    const acc = await accountsOf(v, grid);
    const pl = acc.pl.all, bs = acc.bs;
    // only the weeks in the year (a 53rd week past the year end belongs to the next year), so the cash at the
    // end is the balance sheet's and the next year's start
    const n = acc.yearWeeks.count;
    let low = { week: 0, amount: Infinity };
    grid.closing.slice(0, n).forEach((c, i) => { if (c < low.amount) low = { week: i, amount: c }; });
    years.push({
      projectionId: p.id, yearEnd: p.yearEnd.toISOString().slice(0, 10), versionId: v.id, label: v.label, marked: p.mainVersionId === v.id,
      signed: !!v.signedAt, real: v.actualWeeks ? grid.dates[v.actualWeeks - 1] ?? null : null, followsOn: !!v.followsOn,
      cashStart: v.openingBalance, moneyIn: sum(grid.moneyIn.slice(0, n)), moneyOut: sum(grid.moneyOut.slice(0, n)), cashEnd: bs.cash.end,
      lowest: { amount: n ? low.amount : v.openingBalance, date: grid.dates[low.week] ?? null },
      sales: pl.sections.find(s => s.key === "sales")?.total ?? 0, gross: pl.grossTotal, profit: pl.netTotal, tax: pl.ct?.tax ?? 0, afterTax: pl.afterTax ?? pl.netTotal,
      lossOut: pl.ct?.lossOut ?? 0,
      assets: bs.assets.end, liabilities: bs.liabilities.end, net: bs.net.end, balances: Math.abs(bs.check) < 0.01,
    });
  }
  return NextResponse.json({ years });
}
