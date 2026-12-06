// Emailed invoices: set several aside at once (6 Dec 2026), e.g. statements, junk or duplicates.
// POST { ids: [...], reason }. Only waiting ones; filing stays one at a time, as each needs checking.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";

export async function POST(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, 500);
  if (!ids.length) return NextResponse.json({ error: "Tick some invoices first" }, { status: 400 });
  const reason = typeof b.reason === "string" ? b.reason.trim().slice(0, 300) : "";
  if (!reason) return NextResponse.json({ error: "Say why they're being set aside (e.g. statements, or already paid)" }, { status: 400 });
  const r = await prisma.emailedInvoice.updateMany({
    where: { id: { in: ids }, status: "waiting" },
    data: { status: "set_aside", setAsideReason: reason, doneById: who.userId, doneAt: new Date() },
  });
  return NextResponse.json({ done: r.count, skipped: ids.length - r.count });
}
