// POs against budget lines (14 Dec 2026): keep a PO's spend row on its budget line in step with it.
// Call after anything that changes a PO's status, total or budget line. Rules: lib/poBudgetCore.ts.
import { prisma } from "@/lib/prisma";
import { poTotal } from "@/lib/purchaseOrders";
import { budgetPlan } from "@/lib/poBudgetCore";

export async function syncPoBudget(poId: number) {
  const po = await prisma.purchaseOrder.findUnique({
    where: { id: poId },
    select: { number: true, status: true, budgetLineId: true, budgetExpenseId: true, supplierName: true, supplier: { select: { name: true } }, lines: { orderBy: { sortOrder: "asc" }, select: { description: true, quantity: true, unitCost: true } }, budgetExpense: { select: { id: true, budgetLineId: true, spent: true, issuedForPayment: true } } },
  });
  if (!po) return;
  const plan = budgetPlan({ number: po.number, status: po.status, total: poTotal(po.lines), supplier: po.supplier?.name ?? po.supplierName, firstLine: po.lines[0]?.description ?? null, budgetLineId: po.budgetLineId }, po.budgetExpense);
  if (plan.kind === "delete") {
    await prisma.$transaction([prisma.purchaseOrder.update({ where: { id: poId }, data: { budgetExpenseId: null } }), prisma.expense.delete({ where: { id: plan.id } })]);
  } else if (plan.kind === "zero") {
    await prisma.expense.update({ where: { id: plan.id }, data: { committed: 0 } });
  } else if (plan.kind === "upsert") {
    if (plan.id) await prisma.expense.update({ where: { id: plan.id }, data: plan.data });
    else {
      const e = await prisma.expense.create({ data: { ...plan.data, notes: "From the purchase order: changes with it" } });
      await prisma.purchaseOrder.update({ where: { id: poId }, data: { budgetExpenseId: e.id } });
    }
  }
}

/** Check a budget line can take this PO: it must be on the PO's show. */
export async function checkBudgetLine(budgetLineId: number | null, productionId: number | null): Promise<string | null> {
  if (budgetLineId == null) return null;
  if (!productionId) return "Pick the show first, then its budget line";
  return (await prisma.budgetLine.count({ where: { id: budgetLineId, productionId } })) ? null : "That budget line isn't on this show";
}
