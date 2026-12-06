// Finance (6 Dec 2026): search and filter sales or purchase invoices on the server, 50 at a time,
// with totals for everything that matches, so the lists stay quick however many invoices there are.
// GET ?type=sales|purchase &q= &status= &entityId= &partyId= (a client/supplier id, or "none" for not
// linked) &from= &to= (issue date) &sort=newest|due|biggest &skip=
import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { toDate } from "@/lib/parse";

export const dynamic = "force-dynamic";
const PAGE = 50;
const r2 = (n: number) => Math.round(n * 100) / 100;

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const p = req.nextUrl.searchParams;
  const type = p.get("type") === "purchase" ? "purchase" : "sales";
  const now = new Date();
  const and: Prisma.CompanyInvoiceWhereInput[] = [{ type }];

  const q = (p.get("q") ?? "").trim().slice(0, 100);
  if (q) {
    const or: Prisma.CompanyInvoiceWhereInput[] = ["party", "number", "reference", "description", "production", "notes"].map(f => ({ [f]: { contains: q } }));
    or.push(type === "sales" ? { client: { name: { contains: q } } } : { supplier: { name: { contains: q } } });
    const n = Number(q.replace(/[£,\s]/g, ""));
    if (q.replace(/[£,\s]/g, "") !== "" && Number.isFinite(n)) or.push({ netAmount: n }, { vatAmount: n });
    and.push({ OR: or });
  }
  const status = p.get("status");
  if (status === "overdue") and.push({ kind: "invoice", OR: [{ status: "overdue" }, { status: { not: "paid" }, dueDate: { lt: now } }] });
  else if (status === "unpaid") and.push({ kind: "invoice", status: { not: "paid" } });
  else if (status === "part") and.push({ kind: "invoice", status: { not: "paid" }, paidAmount: { gt: 0 } });
  else if (status === "credit") and.push({ kind: "credit" });
  else if (status === "approval") and.push({ type: "purchase", approval: { in: ["waiting", "queried"] } });
  else if (status && status !== "all") and.push({ status });
  const entityId = Number(p.get("entityId"));
  if (Number.isInteger(entityId) && entityId > 0) and.push({ entityId });
  const partyId = p.get("partyId");
  const key = type === "sales" ? "clientId" : "supplierId";
  if (partyId === "none") and.push({ [key]: null });
  else if (partyId && Number.isInteger(Number(partyId))) and.push({ [key]: Number(partyId) });
  const from = toDate(p.get("from")), to = toDate(p.get("to"));
  if (from) and.push({ issueDate: { gte: from } });
  if (to) { const end = new Date(to); end.setUTCDate(end.getUTCDate() + 1); and.push({ issueDate: { lt: end } }); }
  const where: Prisma.CompanyInvoiceWhereInput = { AND: and };

  const sort = p.get("sort");
  const orderBy: Prisma.CompanyInvoiceOrderByWithRelationInput[] =
    sort === "due" ? [{ dueDate: { sort: "asc", nulls: "last" } }, { id: "desc" }]
    : sort === "biggest" ? [{ netAmount: "desc" }, { id: "desc" }]
    : [{ issueDate: { sort: "desc", nulls: "first" } }, { id: "desc" }];
  const skip = Math.max(0, Math.min(100000, Number(p.get("skip")) || 0));

  const [items, total, sums, credits, unpaid] = await Promise.all([
    prisma.companyInvoice.findMany({
      where, orderBy, skip, take: PAGE,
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
