-- POs against budget lines (14 Dec 2026): the budget line a PO is against, and the spend row it keeps in step
ALTER TABLE "PurchaseOrder" ADD COLUMN "budgetLineId" INTEGER REFERENCES "BudgetLine" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PurchaseOrder" ADD COLUMN "budgetExpenseId" INTEGER REFERENCES "Expense" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE UNIQUE INDEX "PurchaseOrder_budgetExpenseId_key" ON "PurchaseOrder"("budgetExpenseId");
