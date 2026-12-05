-- Invoice matching: the net of each invoice, and a log of matches against the suggestions
ALTER TABLE "SpendDocument" ADD COLUMN "invoiceNet" REAL;

CREATE TABLE "InvoiceMatchLog" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER,
    "productionId" INTEGER,
    "supplier" TEXT,
    "invoiceNumber" TEXT,
    "topLineId" INTEGER,
    "topExpenseId" INTEGER,
    "chosenLineId" INTEGER NOT NULL,
    "chosenExpenseId" INTEGER,
    "rank" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "InvoiceMatchLog_createdAt_idx" ON "InvoiceMatchLog"("createdAt");
