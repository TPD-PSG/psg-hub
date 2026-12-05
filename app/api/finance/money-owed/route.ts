// Money owed (5 Dec 2026): unpaid sales invoices and invoiced PM fees, aged, per company. Finance only.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { moneyOwed } from "@/lib/moneyOwedData";
import { bucketTotals } from "@/lib/moneyOwed";

export async function GET(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const e = req.nextUrl.searchParams.get("entity");
  const entityId = e === "none" ? "none" : e && /^\d+$/.test(e) ? Number(e) : null;
  const [rows, entities] = await Promise.all([
    moneyOwed({ entityId }),
    prisma.entity.findMany({ where: { archived: false }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, shortName: true } }),
  ]);
  return NextResponse.json({ rows, totals: bucketTotals(rows), entities });
}
