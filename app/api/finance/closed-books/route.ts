// Closed books (13 Dec 2026): the date the books are closed up to. Anyone in Finance can see it; only
// admins set or clear it. PUT { date: "yyyy-mm-dd" | null }
import { NextRequest, NextResponse } from "next/server";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { closedUpTo, setClosedUpTo } from "@/lib/financeLock";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const by = (await prisma.setting.findUnique({ where: { key: "finance.closedUpTo.by" } }))?.value;
  let last: { name: string | null; at: string } | null = null;
  try { last = by ? JSON.parse(by) : null; } catch { last = null; }
  return NextResponse.json({ date: await closedUpTo(), canSet: who.admin, last });
}

export async function PUT(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  if (!who.admin) return NextResponse.json({ error: "Only an admin can close or open the books" }, { status: 403 });
  const v = (await req.json().catch(() => ({})) as { date?: unknown }).date;
  const date = typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v)) ? v : null;
  if (v && !date) return NextResponse.json({ error: "Pick a date" }, { status: 400 });
  if (date && date > new Date().toISOString().slice(0, 10)) return NextResponse.json({ error: "The books can't be closed for a date that hasn't happened yet" }, { status: 400 });
  await setClosedUpTo(date);
  // Who changed it last, shown beside it
  const me = await prisma.user.findUnique({ where: { id: who.userId }, select: { name: true } });
  const by = JSON.stringify({ name: me?.name ?? null, at: new Date().toISOString() });
  await prisma.setting.upsert({ where: { key: "finance.closedUpTo.by" }, create: { key: "finance.closedUpTo.by", value: by }, update: { value: by } });
  return NextResponse.json({ date });
}
