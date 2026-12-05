-- CreateTable
CREATE TABLE "EmailedInvoice" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "mailbox" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "attachmentName" TEXT NOT NULL,
    "subject" TEXT,
    "fromAddress" TEXT,
    "fromName" TEXT,
    "receivedAt" DATETIME NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL DEFAULT 0,
    "file" TEXT NOT NULL DEFAULT '',
    "fileKey" TEXT,
    "supplier" TEXT,
    "invoiceNumber" TEXT,
    "poNumber" TEXT,
    "issueDate" DATETIME,
    "dueDate" DATETIME,
    "net" REAL,
    "vat" REAL,
    "gross" REAL,
    "summary" TEXT,
    "readError" TEXT,
    "status" TEXT NOT NULL DEFAULT 'waiting',
    "filedAs" TEXT,
    "filedNote" TEXT,
    "expenseId" INTEGER,
    "purchaseOrderId" INTEGER,
    "jobCostId" INTEGER,
    "companyInvoiceId" INTEGER,
    "setAsideReason" TEXT,
    "doneById" INTEGER,
    "doneAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EmailedInvoice_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "PurchaseOrder" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "EmailedInvoice_jobCostId_fkey" FOREIGN KEY ("jobCostId") REFERENCES "JobCost" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "EmailedInvoice_companyInvoiceId_fkey" FOREIGN KEY ("companyInvoiceId") REFERENCES "CompanyInvoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "EmailedInvoice_doneById_fkey" FOREIGN KEY ("doneById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "EmailedInvoice_jobCostId_key" ON "EmailedInvoice"("jobCostId");

-- CreateIndex
CREATE UNIQUE INDEX "EmailedInvoice_companyInvoiceId_key" ON "EmailedInvoice"("companyInvoiceId");

-- CreateIndex
CREATE INDEX "EmailedInvoice_status_mailbox_idx" ON "EmailedInvoice"("status", "mailbox");

-- CreateIndex
CREATE INDEX "EmailedInvoice_purchaseOrderId_idx" ON "EmailedInvoice"("purchaseOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "EmailedInvoice_messageId_attachmentName_key" ON "EmailedInvoice"("messageId", "attachmentName");

