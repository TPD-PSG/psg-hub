// Finance (6 Dec 2026): search and filter sales or purchase invoices on the server, 50 at a time,
// with totals for everything that matches, so the lists stay quick however many invoices there are.
// GET ?type=sales|purchase &q= &status= &entityId= &partyId= (a client/supplier id, or "none" for not
// linked) &from= &to= (issue date) &sort=newest|due|biggest &skip=
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { invoiceSearch } from "@/lib/invoiceSearch";

export const dynamic = "force-dynamic";
const PAGE = 50;
const r2 = (n: number) => Math.round(n * 100) / 100;

export async function GET(req: NextRequest) {
  const fin = await requireFinanceStaff(); // Finance only, checked here as well as at the door (6 Dec 2026)
  if ("error" in fin) return fin.error;
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const p = req.nextUrl.searchParams;
  const { and, where, orderBy } = invoiceSearch(p, fin.limit);
  const skip = Math.max(0, Math.min(100000, Number(p.get("skip")) || 0));

  const [items, total, sums, credits, unpaid] = await Promise.all([
    prisma.companyInvoice.findMany({
      where, orderBy, skip, take: PAGE,
      omit: { fileData: true, fileKey: true },
      include: { client: { select: { id: true, name: true } }, supplier: { select: { id: true, name: true } }, entity: { select: { id: true, name: true, shortName: true } }, creditFor: { select: { id: true, number: true } }, approver: { select: { name: true } }, approvedBy: { select: { name: true } } },
    }),
    prisma.companyInvoice.count({ where }),
    prisma.companyInvoice.aggregate({ where: { AND: [...and, { kind: "invoice" }] }, _sum: { netAmount: true, vatAmount: true } }),
    // Credit notes count as minus
    prisma.companyInvoice.aggregate({ where: { AND: [...and, { kind: "credit" }] }, _sum: { netAmount: true, vatAmount: true } }),
    // What's still to come in or pay: each unpaid invoice less its part payments and credit notes
    prisma.companyInvoice.aggregate({ where: { AND: [...and, { kind: "invoice", status: { not: "paid" } }] }, _sum: { netAmount: true, vatAmount: true, paidAmount: true } }),
  ]);
  const net = (sums._sum.netAmount ?? 0) - (credits._sum.netAmount ?? 0), vat = (sums._sum.vatAmount ?? 0) - (credits._sum.vatAmount ?? 0);
  return NextResponse.json({
    items, total, more: skip + items.length < total, page: PAGE,
    sums: { net: r2(net), vat: r2(vat), gross: r2(net + vat), unpaid: r2((unpaid._sum.netAmount ?? 0) + (unpaid._sum.vatAmount ?? 0) - (unpaid._sum.paidAmount ?? 0)) },
  });
}
