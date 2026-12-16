-- 16 Dec 2026 (Toby): an emailed-in invoice split across overheads, jobs, POs and show budgets
CREATE TABLE "EmailedInvoiceSplit" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "emailedInvoiceId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "net" REAL NOT NULL,
    "vat" REAL NOT NULL DEFAULT 0,
    "label" TEXT NOT NULL,
    "jobId" INTEGER,
    "purchaseOrderId" INTEGER,
    "jobCostId" INTEGER,
    "expenseId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EmailedInvoiceSplit_emailedInvoiceId_fkey" FOREIGN KEY ("emailedInvoiceId") REFERENCES "EmailedInvoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "EmailedInvoiceSplit_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "PurchaseOrder" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "EmailedInvoiceSplit_emailedInvoiceId_idx" ON "EmailedInvoiceSplit"("emailedInvoiceId");
CREATE INDEX "EmailedInvoiceSplit_purchaseOrderId_idx" ON "EmailedInvoiceSplit"("purchaseOrderId");
