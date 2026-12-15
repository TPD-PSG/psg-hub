// Inter-company months (stage 2, 11 Dec 2026). POST { month }: draft it now from the rules (the daily
// job does this on the 1st); Finance editors only. Reading a month is GET /api/intercompany/months,
// which the named approvers can open too.
import { NextRequest, NextResponse } from "next/server";
import { requireFinanceEditor } from "@/lib/emailedInvoices";
import { draftMonth, personName } from "@/lib/intercompanyMonths";
import { goodMonth, readPartner, ukMonth } from "@/lib/intercompanyCore";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as { month?: unknown; partner?: unknown };
  const month = b.month ?? ukMonth();
  if (!goodMonth(month) || month > ukMonth()) return NextResponse.json({ error: "Pick this month or an earlier one" }, { status: 400 });
  const r = await draftMonth(month, await personName(who.userId), readPartner(b.partner));
  return NextResponse.json({ month: r.month.month, made: r.made }, { status: r.made ? 201 : 200 });
}
