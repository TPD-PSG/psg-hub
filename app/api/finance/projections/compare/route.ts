// Finance › Projections stage 7 (13 Dec 2026): compare two versions of the same company's year.
// GET ?a=<version id>&b=<version id> → each version's summary (cash at the start, money in and out, lowest
// point, year end, P&L profit), both weekly closing balances lined up by week, the week they differ most,
// and the year totals side by side by section, Sage code and part. No pay, so no See salaries needed.
import { NextRequest, NextResponse } from "next/server";
import { requireProjections } from "@/lib/projectionsAccess";
import { bookOfEntity, nominalList } from "@/lib/nominalCodes";
import { projectionCompanies } from "@/lib/projectionsData";
import { biggestGap, compareRows, lineUp } from "@/lib/projectionsCompare";
import { sideOf } from "@/lib/projectionsExtras";
import { loadVersion, positiveId } from "@/lib/projectionsVersion";

export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  const who = await requireProjections();
  if ("error" in who) return who.error;
  const q = req.nextUrl.searchParams;
  const ida = positiveId(q.get("a")), idb = positiveId(q.get("b"));
  if (!ida || !idb || ida === idb) return NextResponse.json({ error: "Choose two different versions to compare" }, { status: 400 });
  const [va, vb] = await Promise.all([loadVersion(ida), loadVersion(idb)]);
  if (!va || !vb) return NextResponse.json({ error: "One of those versions isn't there any more" }, { status: 404 });
  if (va.projectionId !== vb.projectionId) return NextResponse.json({ error: "Compare versions of the same company and year" }, { status: 400 });
  const [A, B] = [await sideOf(va), await sideOf(vb)];
  const cash = lineUp(A.side, B.side);
  const [nominals, companies] = await Promise.all([nominalList(await bookOfEntity(va.projection.entityId), true), projectionCompanies()]);
  const names = new Map(nominals.map(n => [n.code, n.name]));
  const parts = new Map((companies.find(c => c.id === va.projection.entityId)?.parts ?? []).map(p => [p.id, p.name]));
  const rows = compareRows(A.side, B.side).map(r => ({ ...r, codeName: names.get(r.nominalCode) ?? null, part: r.partEntityId ? parts.get(r.partEntityId) ?? null : null }));
  return NextResponse.json({
    a: A.summary, b: B.summary, dates: cash.dates, closingA: cash.a, closingB: cash.b, biggestGap: biggestGap(cash.dates, cash.a, cash.b),
    rows, showParts: parts.size > 1,
  });
}
