// Supplier invoices to approve (6 Dec 2026): what's waiting on you as a budget owner (your PO or job,
// your show's team), or, for Finance, everything. Any PSG staff member; not under /api/invoices,
// which needs the Finance section.
// GET ?show=waiting|queried|done & all=1 (Finance and admins: everyone's, not just yours)
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { canAccess, parsePerms } from "@/lib/permissions";
import type { Prisma } from "@prisma/client";

const SHOWS = ["waiting", "queried", "done"] as const;

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const u = session.user as { id?: string; role?: string; permissions?: string | null };
  const role = u.role ?? "";
  if (role !== "admin" && role !== "member") return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  const me = Number(u.id);
  const finance = role === "admin" || canAccess(parsePerms(u.permissions ?? null), "finance", role);
  const sp = req.nextUrl.searchParams;
  const show = (SHOWS as readonly string[]).includes(sp.get("show") ?? "") ? sp.get("show")! : "waiting";
  const all = finance && sp.get("all") === "1";

  const teams = (await prisma.productionTeam.findMany({ where: { userId: me }, select: { productionId: true } })).map(t => t.productionId);
  const mine: Prisma.CompanyInvoiceWhereInput = {
    OR: [
      { approverId: me },
      ...(teams.length ? [{ approverId: null, approveProductionId: { in: teams } }] : []),
      // Nobody named: Finance approves it
      ...(finance ? [{ approverId: null, approveProductionId: null }] : []),
    ],
  };
  const where: Prisma.CompanyInvoiceWhereInput = {
    type: "purchase", status: { not: "void" },
    ...(show === "done"
      ? { approval: "approved", approvedAt: { gte: new Date(Date.now() - 60 * 86400e3) }, ...(all ? {} : { approvedById: me }) }
      : { approval: show, ...(all ? {} : mine) }),
  };
  const rows = await prisma.companyInvoice.findMany({
    where,
    orderBy: show === "done" ? { approvedAt: "desc" } : [{ dueDate: "asc" }, { id: "asc" }],
    take: 200,
    select: {
      id: true, party: true, reference: true, description: true, forWhat: true, netAmount: true, vatAmount: true, issueDate: true, dueDate: true,
      status: true, approval: true, approvalNote: true, approvedAt: true, approverId: true, approveProductionId: true, createdAt: true,
      approver: { select: { name: true } }, approvedBy: { select: { name: true } }, emailedInvoice: { select: { id: true, name: true } }, fileName: true,
    },
  });
  const prodIds = [...new Set(rows.map(r => r.approveProductionId).filter((x): x is number => !!x))];
  const prods = new Map((prodIds.length ? await prisma.production.findMany({ where: { id: { in: prodIds } }, select: { id: true, name: true } }) : []).map(p => [p.id, p.name]));
  const count = async (approval: string) => prisma.companyInvoice.count({ where: { type: "purchase", approval, status: { not: "void" }, ...(all ? {} : mine) } });
  const [waiting, queried] = await Promise.all([count("waiting"), count("queried")]);

  return NextResponse.json({
    finance,
    counts: { waiting, queried },
    invoices: rows.map(r => ({
      id: r.id, party: r.party, reference: r.reference, description: r.description, forWhat: r.forWhat,
      net: r.netAmount, vat: r.vatAmount, gross: Math.round((r.netAmount + r.vatAmount) * 100) / 100,
      issueDate: r.issueDate, dueDate: r.dueDate, paid: r.status === "paid",
      approval: r.approval, approvalNote: r.approvalNote, approvedAt: r.approvedAt, approvedBy: r.approvedBy?.name ?? null,
      whoApproves: r.approver?.name ?? (r.approveProductionId ? `${prods.get(r.approveProductionId) ?? "The show"}'s team` : "Finance"),
      file: r.emailedInvoice ? { name: r.emailedInvoice.name } : r.fileName ? { name: r.fileName } : null,
    })),
  });
}
