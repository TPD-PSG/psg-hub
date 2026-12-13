// Finance › Projections stage 2 (13 Dec 2026): the whole group for one year — each company's newest
// version, its weekly net cash and running balance, and the group's total, lined up by week.
// 13 Dec 2026: also the group's P&L (by Sage code and month) and balance sheet, added up from each
// company's own, with one line per company beside them (lib/projectionsGroupAccounts.ts).
// 13 Dec 2026: each year's main version; inter-company lines left out of the group's sales and costs (with a
// check that both sides agree); and what group relief could save.
import { NextRequest, NextResponse } from "next/server";
import { requireProjections } from "@/lib/projectionsAccess";
import { groupYear } from "@/lib/projectionsGroup";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const who = await requireProjections();
  if ("error" in who) return who.error;
  const ye = req.nextUrl.searchParams.get("yearEnd") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ye)) return NextResponse.json({ error: "Choose a year" }, { status: 400 });
  return NextResponse.json(await groupYear(ye));
}
