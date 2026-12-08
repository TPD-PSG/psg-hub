// A supplier's bank details (6 Dec 2026), Finance only. GET: the details (in full, for checking; each
// look is logged) and the log of changes. PUT { accountName, sortCode, accountNumber, receiverType }: save them.
// DELETE: remove them. Every change is logged and the rest of Finance is told.
import { NextRequest, NextResponse } from "next/server";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { checkBank } from "@/lib/wiseCsv";
import { bankHistory, bankLooks, banksFor, logBankLook, markBankChecked, saveBank } from "@/lib/supplierBank";

type Ctx = { params: Promise<{ id: string }> };
const idOf = async (params: Ctx["params"]) => { const n = Number((await params).id); return Number.isInteger(n) && n > 0 ? n : 0; };

export async function GET(_: NextRequest, { params }: Ctx) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const id = await idOf(params);
  const bank = (await banksFor([id], true)).get(id) ?? null;
  const looks = await bankLooks(id); // who looked before you
  if (bank) await logBankLook([id], who.userId, "viewed"); // every look at the full numbers is logged (stage 1b)
  return NextResponse.json({ bank, history: await bankHistory(id), looks }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(req: NextRequest, { params }: Ctx) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const id = await idOf(params);
  const checked = checkBank(await req.json().catch(() => ({})));
  if ("error" in checked) return NextResponse.json({ error: checked.error }, { status: 400 });
  const r = await saveBank(id, who.userId, checked.bank);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ changed: r.changed, bank: (await banksFor([id], true)).get(id) ?? null });
}

export async function DELETE(_: NextRequest, { params }: Ctx) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const r = await saveBank(await idOf(params), who.userId, null);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ changed: r.changed });
}

// POST { checked: true } (8 Dec 2026): Finance has rung them and checked details they typed themselves.
export async function POST(req: NextRequest, { params }: Ctx) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const id = await idOf(params);
  if ((await req.json().catch(() => ({})))?.checked !== true) return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const r = await markBankChecked(id, who.userId);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ changed: r.changed, bank: (await banksFor([id], true)).get(id) ?? null });
}
