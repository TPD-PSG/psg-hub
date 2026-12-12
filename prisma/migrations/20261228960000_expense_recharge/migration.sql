-- Production expenses recharged to the client (12 Dec 2026, Toby): PSG expenses, rechargeable haulage and
-- approved claims linked to a show go on a draft sales invoice from Finance, a line each; each cost is linked
-- to its invoice so it's never billed twice. Every cost is recharged unless Finance leave it out.
ALTER TABLE "Expense" ADD COLUMN "recharge" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Expense" ADD COLUMN "rechargeInvoiceId" INTEGER REFERENCES "CompanyInvoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Expense_rechargeInvoiceId_idx" ON "Expense"("rechargeInvoiceId");
ALTER TABLE "HaulageMovement" ADD COLUMN "rechargeInvoiceId" INTEGER REFERENCES "CompanyInvoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "HaulageMovement_rechargeInvoiceId_idx" ON "HaulageMovement"("rechargeInvoiceId");
ALTER TABLE "ProductionExpense" ADD COLUMN "recharge" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "ProductionExpense" ADD COLUMN "rechargeInvoiceId" INTEGER REFERENCES "CompanyInvoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "ProductionExpense_rechargeInvoiceId_idx" ON "ProductionExpense"("rechargeInvoiceId");
