ALTER TABLE "BankLine" ADD COLUMN "direction" TEXT NOT NULL DEFAULT 'in';
ALTER TABLE "BankLine" ADD COLUMN "kind" TEXT;
ALTER TABLE "BankLine" ADD COLUMN "expenseId" INTEGER;
ALTER TABLE "BankLine" ADD COLUMN "expensePrev" TEXT;
ALTER TABLE "BankLine" ADD COLUMN "nominalCode" TEXT;
ALTER TABLE "BankLine" ADD COLUMN "taxCode" TEXT;
ALTER TABLE "BankLine" ADD COLUMN "vat" REAL;
ALTER TABLE "BankLine" ADD COLUMN "details" TEXT;
ALTER TABLE "BankLine" ADD COLUMN "receiptName" TEXT;
ALTER TABLE "BankLine" ADD COLUMN "receiptMime" TEXT;
ALTER TABLE "BankLine" ADD COLUMN "receiptFile" TEXT NOT NULL DEFAULT '';
ALTER TABLE "BankLine" ADD COLUMN "receiptKey" TEXT;
ALTER TABLE "BankLine" ADD COLUMN "sageExportId" INTEGER;
ALTER TABLE "BankLine" ADD COLUMN "auto" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "BankLine_direction_status_idx" ON "BankLine"("direction", "status");
CREATE TABLE "BankPayeeRule" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "payee" TEXT NOT NULL,
    "nominalCode" TEXT NOT NULL,
    "taxCode" TEXT NOT NULL,
    "details" TEXT,
    "updatedAt" DATETIME NOT NULL
);
CREATE UNIQUE INDEX "BankPayeeRule_payee_key" ON "BankPayeeRule"("payee");
