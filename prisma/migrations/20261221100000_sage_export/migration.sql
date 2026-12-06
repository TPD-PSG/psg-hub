-- AlterTable
ALTER TABLE "Supplier" ADD COLUMN "accountRef" TEXT;

-- CreateTable
CREATE TABLE "SageExport" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "byId" INTEGER,
    "rows" INTEGER NOT NULL,
    "invoices" INTEGER NOT NULL,
    "payments" INTEGER NOT NULL,
    "summary" TEXT NOT NULL,
    "csv" TEXT NOT NULL,
    "undoneAt" DATETIME,
    "undoneById" INTEGER,
    CONSTRAINT "SageExport_byId_fkey" FOREIGN KEY ("byId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "SageExport_undoneById_fkey" FOREIGN KEY ("undoneById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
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
    CONSTRAINT "CompanyInvoice_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CompanyInvoice_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CompanyInvoice_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CompanyInvoice_creditForId_fkey" FOREIGN KEY ("creditForId") REFERENCES "CompanyInvoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CompanyInvoice_approverId_fkey" FOREIGN KEY ("approverId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CompanyInvoice_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CompanyInvoice_sageExportId_fkey" FOREIGN KEY ("sageExportId") REFERENCES "SageExport" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_CompanyInvoice" ("approval", "approvalNote", "approveProductionId", "approvedAt", "approvedById", "approverId", "clientId", "createdAt", "creditForId", "description", "dueDate", "entityId", "expenseId", "forWhat", "id", "issueDate", "jobId", "kind", "netAmount", "notes", "number", "paidAmount", "paidAt", "party", "production", "productionId", "purchaseOrderId", "reference", "sentAt", "sentTo", "status", "supplierId", "type", "updatedAt", "vatAmount") SELECT "approval", "approvalNote", "approveProductionId", "approvedAt", "approvedById", "approverId", "clientId", "createdAt", "creditForId", "description", "dueDate", "entityId", "expenseId", "forWhat", "id", "issueDate", "jobId", "kind", "netAmount", "notes", "number", "paidAmount", "paidAt", "party", "production", "productionId", "purchaseOrderId", "reference", "sentAt", "sentTo", "status", "supplierId", "type", "updatedAt", "vatAmount" FROM "CompanyInvoice";
DROP TABLE "CompanyInvoice";
ALTER TABLE "new_CompanyInvoice" RENAME TO "CompanyInvoice";
CREATE UNIQUE INDEX "CompanyInvoice_number_key" ON "CompanyInvoice"("number");
CREATE INDEX "CompanyInvoice_type_status_idx" ON "CompanyInvoice"("type", "status");
CREATE INDEX "CompanyInvoice_approval_idx" ON "CompanyInvoice"("approval");
CREATE INDEX "CompanyInvoice_approverId_idx" ON "CompanyInvoice"("approverId");
CREATE INDEX "CompanyInvoice_clientId_idx" ON "CompanyInvoice"("clientId");
CREATE INDEX "CompanyInvoice_supplierId_idx" ON "CompanyInvoice"("supplierId");
CREATE INDEX "CompanyInvoice_sageExportId_idx" ON "CompanyInvoice"("sageExportId");
CREATE TABLE "new_InvoicePayment" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "invoiceId" INTEGER NOT NULL,
    "amount" REAL NOT NULL,
    "paidOn" DATETIME NOT NULL,
    "method" TEXT,
    "note" TEXT,
    "byId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sageExportId" INTEGER,
    CONSTRAINT "InvoicePayment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "CompanyInvoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "InvoicePayment_byId_fkey" FOREIGN KEY ("byId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "InvoicePayment_sageExportId_fkey" FOREIGN KEY ("sageExportId") REFERENCES "SageExport" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_InvoicePayment" ("amount", "byId", "createdAt", "id", "invoiceId", "method", "note", "paidOn") SELECT "amount", "byId", "createdAt", "id", "invoiceId", "method", "note", "paidOn" FROM "InvoicePayment";
DROP TABLE "InvoicePayment";
ALTER TABLE "new_InvoicePayment" RENAME TO "InvoicePayment";
CREATE INDEX "InvoicePayment_invoiceId_idx" ON "InvoicePayment"("invoiceId");
CREATE INDEX "InvoicePayment_sageExportId_idx" ON "InvoicePayment"("sageExportId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

