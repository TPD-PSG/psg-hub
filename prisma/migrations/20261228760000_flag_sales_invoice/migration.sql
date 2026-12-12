-- A hire or crew job flagged ready to invoice makes a draft sales invoice (12 Dec 2026)
ALTER TABLE "FinanceFlag" ADD COLUMN "salesInvoiceId" INTEGER REFERENCES "CompanyInvoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE UNIQUE INDEX "FinanceFlag_salesInvoiceId_key" ON "FinanceFlag"("salesInvoiceId");
