// Cash flow: regular money in or out the Hub can't see (wages, rent, loan repayments, VAT), per company.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { itemData } from "@/lib/cashFlowItems";

export async function POST(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const d = await itemData(await req.json().catch(() => ({})), true);
  if ("error" in d) return NextResponse.json({ error: d.error }, { status: 400 });
  const item = await prisma.cashFlowItem.create({ data: d.data as Parameters<typeof prisma.cashFlowItem.create>[0]["data"] });
  return NextResponse.json({ item }, { status: 201 });
}
