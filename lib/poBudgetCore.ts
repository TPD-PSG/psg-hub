// POs against budget lines (14 Dec 2026): what a PO puts on its budget line. Pure, so the test runs it.
// Approved, ordered or delivered: a spend row with the PO's total as committed (Net Cost). Anything else
// (draft, waiting, sent back, cancelled): nothing, unless money has already been spent on that row, when
// it stays with committed at 0 so the spend isn't lost.
export const COMMITS = ["approved", "ordered", "delivered"];

export type PoForBudget = { number: string; status: string; total: number; supplier: string | null; firstLine: string | null; budgetLineId: number | null };
export type RowNow = { id: number; budgetLineId: number; spent: number; issuedForPayment: boolean } | null;

export type BudgetPlan =
  | { kind: "none" }
  | { kind: "delete"; id: number }
  | { kind: "zero"; id: number }
  | { kind: "upsert"; id: number | null; data: { budgetLineId: number; description: string; committed: number; supplier: string | null; poNumber: string } };

export function budgetPlan(po: PoForBudget, row: RowNow): BudgetPlan {
  const commits = COMMITS.includes(po.status) && po.budgetLineId != null;
  if (!commits) {
    if (!row) return { kind: "none" };
    return row.spent > 0 || row.issuedForPayment ? { kind: "zero", id: row.id } : { kind: "delete", id: row.id };
  }
  const description = `PO ${po.number}${po.firstLine ? `: ${po.firstLine}` : ""}`.slice(0, 200);
  return { kind: "upsert", id: row?.id ?? null, data: { budgetLineId: po.budgetLineId!, description, committed: Math.round(po.total * 100) / 100, supplier: po.supplier, poNumber: po.number } };
}

/** The Sage nominal code for a bill: its own, else its PO's budget line's, else the supplier's default. */
export const billNominal = (own: string | null, poLine: string | null | undefined, supplierDefault: string | null | undefined) => own || poLine || supplierDefault || null;
