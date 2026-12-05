// Cash flow: Finance types a company's bank balance on a day; the latest one starts the forecast.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { money, toDate } from "@/lib/parse";

export async function POST(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const entityId = Number(b.entityId);
  if (!Number.isInteger(entityId) || !(await prisma.entity.count({ where: { id: entityId } }))) return NextResponse.json({ error: "Choose the company" }, { status: 400 });
  const amount = money(b.amount);
  if (amount == null) return NextResponse.json({ error: "Put in the balance (it can be minus for an overdraft)" }, { status: 400 });
  const asOf = (typeof b.asOf === "string" && b.asOf ? toDate(b.asOf) : null) ?? new Date();
  if (asOf.getTime() > Date.now() + 86400e3) return NextResponse.json({ error: "The balance can't be for a day in the future" }, { status: 400 });
  const notes = typeof b.notes === "string" && b.notes.trim() ? b.notes.trim().slice(0, 300) : null;
  const balance = await prisma.bankBalance.create({ data: { entityId, amount, asOf, notes, setById: who.userId } });
  return NextResponse.json({ balance }, { status: 201 });
}
