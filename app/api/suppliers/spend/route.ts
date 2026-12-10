// What we've spent with each supplier over the last 12 months (10 Dec 2026): purchase invoices (net,
// less credit notes) and purchase orders (not drafts or cancelled). Finance only, and only the
// companies this person can see.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { financeLevel } from "@/lib/permissions";
import { companyLimit, entityWhere } from "@/lib/companyScope";
import { supplierSpend } from "@/lib/supplierSpendCore";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const who = session.user as { id?: string; role?: string; permissions?: string | null };
  if (!financeLevel(who.role, who.permissions)) return NextResponse.json({ error: "Spend is for people with Finance" }, { status: 403 });
  const limit = who.role === "admin" ? null : await companyLimit(Number(who.id));
  const since = new Date(Date.now() - 365 * 86400000);
  const [suppliers, invoices, pos] = await Promise.all([
    prisma.supplier.findMany({ select: { id: true, name: true } }),
    prisma.companyInvoice.findMany({
      where: { type: "purchase", ...entityWhere(limit), OR: [{ issueDate: { gte: since } }, { issueDate: null, createdAt: { gte: since } }] },
      select: { supplierId: true, party: true, netAmount: true, kind: true },
    }),
    prisma.purchaseOrder.findMany({
      where: { ...entityWhere(limit), createdAt: { gte: since } },
      select: { supplierId: true, supplierName: true, status: true, lines: { select: { quantity: true, unitCost: true } } },
    }),
  ]);
  const spend = supplierSpend(suppliers, invoices, pos.map(p => ({ supplierId: p.supplierId, supplierName: p.supplierName, status: p.status, total: p.lines.reduce((s, l) => s + l.quantity * l.unitCost, 0) })));
  return NextResponse.json({ since: since.toISOString(), spend });
}
