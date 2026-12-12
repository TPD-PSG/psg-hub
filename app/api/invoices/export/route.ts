// Finance invoice lists as a spreadsheet (6 Dec 2026): the ticked invoices (?ids=1,2,3), or every
// invoice matching the list's filters (same params as /api/invoices/search). Up to 5,000 rows.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceStaff } from "@/lib/emailedInvoices";
import { idsParam, invoiceSearch } from "@/lib/invoiceSearch";
import { toCsv } from "@/lib/csv";
import { londonToday } from "@/lib/today";

export const dynamic = "force-dynamic";
const r2 = (n: number) => Math.round(n * 100) / 100;
const APPROVAL: Record<string, string> = { waiting: "Waiting approval", queried: "Queried", approved: "Approved" };

export async function GET(req: NextRequest) {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const p = req.nextUrl.searchParams;
  const { type, where, orderBy } = invoiceSearch(p, who.limit);
  const ids = idsParam(p.get("ids"));
  const rows = await prisma.companyInvoice.findMany({
    where: ids.length ? { AND: [{ type }, { id: { in: ids } }] } : where,
    orderBy, take: 5000,
    omit: { fileData: true, fileKey: true },
    include: { client: { select: { name: true, accountRef: true } }, supplier: { select: { name: true } }, entity: { select: { name: true } }, creditFor: { select: { number: true } } },
  });
  const sales = type === "sales";
  const header = [
    sales ? "Invoice no" : "Their invoice no", "Kind", sales ? "Client" : "Supplier", ...(sales ? ["Sage ref"] : []), "Company", "Description", "Production",
    "Issue date", "Due date", "Net", "VAT", "Gross", "Paid", "Left to pay", "Status", ...(sales ? ["Against invoice", "Sent"] : ["Approval", "For"]),
  ];
  const out = rows.map(i => {
    const credit = i.kind === "credit", gross = r2(i.netAmount + i.vatAmount);
    const sign = credit ? -1 : 1;
    const left = credit || i.status === "paid" ? 0 : r2(Math.max(0, gross - (i.paidAmount ?? 0)));
    return [
      sales ? i.number ?? "Draft" : i.reference ?? "", credit ? "Credit note" : "Invoice", (sales ? i.client?.name : i.supplier?.name) ?? i.party,
      ...(sales ? [i.client?.accountRef ?? ""] : []), i.entity?.name ?? "", i.description, i.production ?? "",
      i.issueDate, i.dueDate, sign * i.netAmount, sign * i.vatAmount, sign * gross, credit ? 0 : r2(i.paidAmount ?? 0), left, i.status,
      ...(sales ? [i.creditFor?.number ?? "", i.sentAt] : [APPROVAL[i.approval ?? ""] ?? "", i.forWhat ?? ""]),
    ];
  });
  const name = `${sales ? "Sales" : "Purchase"} invoices ${londonToday()}.csv`;
  return new NextResponse(toCsv(header, out), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" } });
}
