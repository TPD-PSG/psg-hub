// Repeating invoices (13 Dec 2026). GET: all of them. POST: a new one. Finance (editing: not view only).
import { limitWhere } from "@/lib/financeScope";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceEditor, requireFinanceStaff } from "@/lib/emailedInvoices";
import { recurringFields } from "@/lib/recurringInput";

export const dynamic = "force-dynamic";

export async function GET() {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const list = await prisma.recurringInvoice.findMany({
    where: limitWhere(who.limit), // company limits (13 Dec 2026)
    orderBy: [{ active: "desc" }, { nextDate: "asc" }], take: 500,
    include: { client: { select: { id: true, name: true } }, invoices: { select: { id: true, number: true, issueDate: true, status: true }, orderBy: { id: "desc" }, take: 3 } },
  });
  return NextResponse.json(list.map(r => ({ ...r, lines: JSON.parse(r.lines || "[]") })));
}

export async function POST(req: NextRequest) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const f = await recurringFields(await req.json().catch(() => ({})), false);
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  const r = await prisma.recurringInvoice.create({ data: { ...(f.data as object), byId: who.userId } as never });
  return NextResponse.json(r, { status: 201 });
}
