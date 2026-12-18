// Weekly payment runs (18 Dec 2026): which bank accounts get a run every Friday. GET: the accounts with a tick each.
// PUT { ids }: Finance editors change the ticks.
import { NextRequest, NextResponse } from "next/server";
import { requireFinanceEditor, requireFinanceStaff } from "@/lib/emailedInvoices";
import { keepWeeklyRuns, setWeeklyAccounts, weeklyAccounts } from "@/lib/paymentRuns";

export const dynamic = "force-dynamic";

export async function GET() {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  return NextResponse.json((await weeklyAccounts()).map(a => ({ id: a.id, name: a.name, companies: a.companies.map(c => c.name), weekly: a.weekly })));
}

export async function PUT(req: NextRequest) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as { ids?: unknown };
  if (!Array.isArray(b.ids)) return NextResponse.json({ error: "Say which bank accounts get a weekly run" }, { status: 400 });
  const known = new Set((await weeklyAccounts()).map(a => a.id));
  const ids = b.ids.map(Number).filter(n => known.has(n));
  await setWeeklyAccounts(ids);
  await keepWeeklyRuns();
  return NextResponse.json({ ok: true, ids });
}
