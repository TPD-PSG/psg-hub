// Inter-company months (stage 2, 11 Dec 2026). GET ?month=YYYY-MM (default this month): the month's
// lines, totals and net, or that it isn't drafted yet. POST { month }: draft it now from the rules
// (the daily job does this on the 1st). Finance staff see; Finance editors draft.
import { NextRequest, NextResponse } from "next/server";
import { requireFinanceEditor, requireFinanceStaff } from "@/lib/emailedInvoices";
import { draftMonth, monthView, personName } from "@/lib/intercompanyMonths";
import { goodMonth, ukMonth } from "@/lib/intercompanyCore";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const v = await monthView(req.nextUrl.searchParams.get("month") || ukMonth());
  if (!v) return NextResponse.json({ error: "Not a month" }, { status: 400 });
  return NextResponse.json({ ...v, canEdit: !who.viewOnly });
}

export async function POST(req: NextRequest) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as { month?: unknown };
  const month = b.month ?? ukMonth();
  if (!goodMonth(month) || month > ukMonth()) return NextResponse.json({ error: "Pick this month or an earlier one" }, { status: 400 });
  const r = await draftMonth(month, await personName(who.userId));
  return NextResponse.json({ month: r.month.month, made: r.made }, { status: r.made ? 201 : 200 });
}
