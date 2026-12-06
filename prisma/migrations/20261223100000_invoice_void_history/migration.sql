
-- CreateTable
CREATE TABLE "InvoiceHistory" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "invoiceId" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "detail" TEXT,
    "changes" TEXT,
    "byId" INTEGER,
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InvoiceHistory_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "CompanyInvoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "InvoiceHistory_byId_fkey" FOREIGN KEY ("byId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_CompanyInvoice" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "type" TEXT NOT NULL,
    "reference" TEXT,
    "description" TEXT NOT NULL,
    "party" TEXT NOT NULL,
    "production" TEXT,
    "netAmount" REAL NOT NULL DEFAULT 0,
    "vatAmount" REAL NOT NULL DEFAULT 0,
    "issueDate" DATETIME,
    "dueDate" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "entityId" INTEGER,
    "paidAt" DATETIME,
    "clientId" INTEGER,
    "supplierId" INTEGER,
    "number" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'invoice',
    "creditForId" INTEGER,
    "sentAt" DATETIME,
    "sentTo" TEXT,
    "paidAmount" REAL NOT NULL DEFAULT 0,
    "approval" TEXT,
    "approverId" INTEGER,
    "approveProductionId" INTEGER,
    "approvedById" INTEGER,
    "approvedAt" DATETIME,
    "approvalNote" TEXT,
    "forWhat" TEXT,
    "sageExportId" INTEGER,
    "purchaseOrderId" INTEGER,
    "jobId" INTEGER,
    "productionId" INTEGER,
    "expenseId" INTEGER,
    "voidedAt" DATETIME,
    "voidedById" INTEGER,
    "voidReason" TEXT,
    "fileName" TEXT,
    "fileMime" TEXT,
    "fileSize" INTEGER,
    "fileKey" TEXT,
    "fileData" TEXT,
    CONSTRAINT "CompanyInvoice_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CompanyInvoice_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CompanyInvoice_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CompanyInvoice_creditForId_fkey" FOREIGN KEY ("creditForId") REFERENCES "CompanyInvoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CompanyInvoice_approverId_fkey" FOREIGN KEY ("approverId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CompanyInvoice_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CompanyInvoice_sageExportId_fkey" FOREIGN KEY ("sageExportId") REFERENCES "SageExport" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CompanyInvoice_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_CompanyInvoice" ("approval", "approvalNote", "approveProductionId", "approvedAt", "approvedById", "approverId", "clientId", "createdAt", "creditForId", "description", "dueDate", "entityId", "expenseId", "forWhat", "id", "issueDate", "jobId", "kind", "netAmount", "notes", "number", "paidAmount", "paidAt", "party", "production", "productionId", "purchaseOrderId", "reference", "sageExportId", "sentAt", "sentTo", "status", "supplierId", "type", "updatedAt", "vatAmount") SELECT "approval", "approvalNote", "approveProductionId", "approvedAt", "approvedById", "approverId", "clientId", "createdAt", "creditForId", "description", "dueDate", "entityId", "expenseId", "forWhat", "id", "issueDate", "jobId", "kind", "netAmount", "notes", "number", "paidAmount", "paidAt", "party", "production", "productionId", "purchaseOrderId", "reference", "sageExportId", "sentAt", "sentTo", "status", "supplierId", "type", "updatedAt", "vatAmount" FROM "CompanyInvoice";
DROP TABLE "CompanyInvoice";
ALTER TABLE "new_CompanyInvoice" RENAME TO "CompanyInvoice";
CREATE UNIQUE INDEX "CompanyInvoice_number_key" ON "CompanyInvoice"("number");
CREATE INDEX "CompanyInvoice_type_status_idx" ON "CompanyInvoice"("type", "status");
CREATE INDEX "CompanyInvoice_approval_idx" ON "CompanyInvoice"("approval");
CREATE INDEX "CompanyInvoice_approverId_idx" ON "CompanyInvoice"("approverId");
CREATE INDEX "CompanyInvoice_clientId_idx" ON "CompanyInvoice"("clientId");
CREATE INDEX "CompanyInvoice_supplierId_idx" ON "CompanyInvoice"("supplierId");
CREATE INDEX "CompanyInvoice_sageExportId_idx" ON "CompanyInvoice"("sageExportId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "InvoiceHistory_invoiceId_at_idx" ON "InvoiceHistory"("invoiceId", "at");

