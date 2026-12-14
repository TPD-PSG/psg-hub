// Finance › Purchase orders (8 Dec 2026, Toby: "make a proper PO section", "TWS ones should be
// separate from PSG"). GET lists one side's POs (psg or tws) with what each is for, its total and
// what's been invoiced against it; POST raises a PSG PO (TWS raise theirs in their space, as now).
// Every PSG PO waits for Finance to approve; approving and sending back use /api/purchase-orders/[id].
import { companyLimit } from "@/lib/companyScope";
import { spaceLogoUrl } from "@/lib/entities";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { checkBudgetLine } from "@/lib/poBudget";
import { canApprovePOs, createPurchaseOrder, poLines, poTotal, twsEntityIds, PO_STATUS } from "@/lib/purchaseOrders";

export const dynamic = "force-dynamic";

const me = async () => {
  const session = await auth();
  const u = session?.user as { id?: string; role?: string; permissions?: string | null } | undefined;
  if (!u?.id) return null;
  return { id: Number(u.id), role: u.role ?? "", canApprove: canApprovePOs(u) };
};
const r2 = (n: number) => Math.round(n * 100) / 100;

export async function GET(req: NextRequest) {
  const u = await me();
  if (!u) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (u.role !== "admin" && u.role !== "member") return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  // A show's budget lines, to pick the one a PO is against (14 Dec 2026)
  const blFor = Number(req.nextUrl.searchParams.get("budgetLines") || 0);
  if (blFor) {
    const lines = await prisma.budgetLine.findMany({ where: { productionId: blFor }, orderBy: [{ department: "asc" }, { id: "asc" }], select: { id: true, department: true, description: true, nominalCode: true } });
    return NextResponse.json({ budgetLines: lines.map(l => ({ id: l.id, label: `${l.department}: ${l.description}`, nominal: l.nominalCode })) });
  }
  const side = req.nextUrl.searchParams.get("side") === "tws" ? "tws" : "psg";
  const tws = await twsEntityIds();
  const sideWhere = side === "tws" ? { entityId: { in: tws } } : { OR: [{ entityId: null }, { entityId: { notIn: tws } }] };
  // Company limits (13 Dec 2026): only their companies' POs
  const limit = await companyLimit(u.id);
  const where = limit === null ? sideWhere : { AND: [sideWhere, { entityId: { in: limit } }] };
  const rows = await prisma.purchaseOrder.findMany({
    where, orderBy: { createdAt: "desc" }, take: 1000,
    select: {
      id: true, number: true, status: true, notes: true, sentBackNote: true, cancelledByHandAt: true, crewId: true, createdAt: true, approvedAt: true, orderedAt: true, deliveredAt: true, supplierName: true, crewPlanId: true,
      supplier: { select: { name: true, email: true, phone: true } }, entity: { select: { name: true, shortName: true, slug: true, color: true, logoMime: true, updatedAt: true } }, raisedBy: { select: { id: true, name: true } }, approvedBy: { select: { name: true } },
      job: { select: { id: true, number: true, title: true } }, production: { select: { id: true, name: true } },
      budgetLine: { select: { id: true, department: true, description: true, nominalCode: true } },
      lines: { orderBy: { sortOrder: "asc" }, select: { description: true, quantity: true, unit: true, unitCost: true } },
    },
  });
  const plans = await prisma.crewPlan.findMany({ where: { id: { in: rows.map(r => r.crewPlanId).filter((x): x is number => !!x) } }, select: { id: true, name: true } });
  // What's been invoiced against each PO (11 Dec 2026): each bill's net, and how much of it was expenses
  // that went to Crew expenses (from a freelancer's emailed invoice), so the fee is the rest
  const billRows = rows.length ? await prisma.companyInvoice.findMany({ where: { purchaseOrderId: { in: rows.map(r => r.id) }, type: "purchase", status: { not: "void" } }, orderBy: { id: "asc" }, select: { id: true, purchaseOrderId: true, reference: true, issueDate: true, netAmount: true } }) : [];
  const billExp = billRows.length ? await prisma.emailedInvoice.findMany({ where: { companyInvoiceId: { in: billRows.map(b => b.id) } }, select: { companyInvoiceId: true, crewExpenses: { select: { amount: true } } } }) : [];
  const expOf = new Map(billExp.map(e => [e.companyInvoiceId!, r2(e.crewExpenses.reduce((a, c) => a + c.amount, 0))]));
  const pos = rows.map(r => {
    const plan = plans.find(p => p.id === r.crewPlanId);
    const total = poTotal(r.lines);
    const bills = billRows.filter(b => b.purchaseOrderId === r.id).map(b => {
      const expenses = expOf.get(b.id) ?? 0;
      return { reference: b.reference, date: b.issueDate?.toISOString() ?? null, net: r2(b.netAmount), expenses, fee: r2(b.netAmount - expenses) };
    });
    const invoiced = r2(bills.reduce((a, b) => a + b.fee, 0)); // the fee only: expenses aren't on the PO
    return {
      id: r.id, number: r.number, status: r.status, statusLabel: PO_STATUS[r.status] ?? r.status, supplier: r.supplier?.name ?? r.supplierName ?? "No supplier yet",
      company: r.entity ? r.entity.shortName ?? r.entity.name : null,
      for: plan ? { kind: "crew", label: `Crew booking: ${plan.name}`, href: `/crew/bookings/${plan.id}` } : r.production ? { kind: "show", label: r.production.name, href: `/productions/${r.production.id}` } : r.job ? { kind: "job", label: `${r.job.number} ${r.job.title}`, href: null } : null,
      crewCancelled: !!(plan && r.status === "cancelled" && r.cancelledByHandAt && r.crewId),
      productionId: r.production?.id ?? null, budgetLine: r.budgetLine ? { id: r.budgetLine.id, label: `${r.budgetLine.department}: ${r.budgetLine.description}`, nominal: r.budgetLine.nominalCode } : null,
      total, invoiced, left: r2(total - invoiced), bills, lines: r.lines, notes: r.notes, sentBack: r.status === "draft" ? r.sentBackNote : null,
      raisedBy: r.raisedBy?.name ?? null, mine: r.raisedBy?.id === u.id, approvedBy: r.approvedBy?.name ?? null,
      createdAt: r.createdAt.toISOString(), approvedAt: r.approvedAt?.toISOString() ?? null,
      // For the PDF (11 Dec 2026)
      pdf: {
        number: r.number, status: r.status, notes: r.notes, createdAt: r.createdAt.toISOString(), approvedAt: r.approvedAt?.toISOString() ?? null, orderedAt: r.orderedAt?.toISOString() ?? null,
        supplierName: r.supplierName, supplier: r.supplier ? { name: r.supplier.name, email: r.supplier.email, phone: r.supplier.phone } : null,
        job: r.job ? { number: r.job.number, title: r.job.title } : null, forLabel: plan ? `Crew booking: ${plan.name}` : r.production?.name ?? null,
        raisedBy: r.raisedBy ? { name: r.raisedBy.name } : null, approvedBy: r.approvedBy ? { name: r.approvedBy.name } : null, lines: r.lines,
      },
      pdfCompany: r.entity ? { name: r.entity.name, color: r.entity.color, logoUrl: spaceLogoUrl(r.entity) } : { name: "Production Solutions Group", color: null, logoUrl: null },
    };
  });
  const out: Record<string, unknown> = { side, pos, canApprove: u.canApprove };
  if (side === "psg" && req.nextUrl.searchParams.get("meta") === "1") {
    const [suppliers, productions, entities] = await Promise.all([
      prisma.supplier.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" }, take: 3000 }),
      prisma.production.findMany({ where: { status: { notIn: ["closed", "cancelled", "archived"] } }, select: { id: true, name: true, entityId: true }, orderBy: { name: "asc" }, take: 1000 }),
      prisma.entity.findMany({ where: { archived: false, id: { notIn: tws } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    ]);
    Object.assign(out, { suppliers, productions, entities });
  }
  return NextResponse.json(out);
}

export async function POST(req: NextRequest) {
  const u = await me();
  if (!u) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (u.role !== "admin" && u.role !== "member") return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const tws = await twsEntityIds();
  const entityId = b.entityId ? Number(b.entityId) : null;
  if (entityId && (tws.includes(entityId) || !(await prisma.entity.count({ where: { id: entityId } })))) return NextResponse.json({ error: "Pick one of the PSG companies (TWS raise theirs in their space)" }, { status: 400 });
  const l = await poLines(b.lines, entityId);
  if ("error" in l) return NextResponse.json({ error: l.error }, { status: 400 });
  const supplierId = b.supplierId ? Number(b.supplierId) : null;
  if (supplierId && !(await prisma.supplier.count({ where: { id: supplierId } }))) return NextResponse.json({ error: "Unknown supplier" }, { status: 400 });
  const supplierName = !supplierId && typeof b.supplierName === "string" && b.supplierName.trim() ? b.supplierName.trim().slice(0, 120) : null;
  if (b.submit && !supplierId && !supplierName) return NextResponse.json({ error: "Who is it from? Pick or type the supplier" }, { status: 400 });
  const productionId = b.productionId ? Number(b.productionId) : null;
  if (productionId && !(await prisma.production.count({ where: { id: productionId } }))) return NextResponse.json({ error: "Unknown show" }, { status: 400 });
  const budgetLineId = b.budgetLineId ? Number(b.budgetLineId) : null;
  const lineWhy = await checkBudgetLine(budgetLineId, productionId);
  if (lineWhy) return NextResponse.json({ error: lineWhy }, { status: 400 });
  const po = await createPurchaseOrder({
    entityId, userId: u.id, jobId: null, productionId, budgetLineId, supplierId, supplierName, submit: !!b.submit, lines: l.lines,
    notes: typeof b.notes === "string" && b.notes.trim() ? b.notes.trim().slice(0, 1000) : null,
  });
  return NextResponse.json(po, { status: 201 });
}
