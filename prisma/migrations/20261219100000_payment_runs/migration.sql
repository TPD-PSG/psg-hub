
-- CreateTable
CREATE TABLE "PaymentRun" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "number" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "payOn" DATETIME NOT NULL,
    "note" TEXT,
    "entityId" INTEGER,
    "createdById" INTEGER,
    "paidAt" DATETIME,
    "paidById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PaymentRun_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "PaymentRun_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "PaymentRun_paidById_fkey" FOREIGN KEY ("paidById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PaymentRunItem" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "runId" INTEGER NOT NULL,
    "invoiceId" INTEGER NOT NULL,
    "amount" REAL NOT NULL,
    "paymentId" INTEGER,
    "remittanceSentAt" DATETIME,
    "remittanceTo" TEXT,
    CONSTRAINT "PaymentRunItem_runId_fkey" FOREIGN KEY ("runId") REFERENCES "PaymentRun" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PaymentRunItem_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "CompanyInvoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "PaymentRun_number_key" ON "PaymentRun"("number");

-- CreateIndex
CREATE INDEX "PaymentRun_status_idx" ON "PaymentRun"("status");

-- CreateIndex
CREATE INDEX "PaymentRunItem_invoiceId_idx" ON "PaymentRunItem"("invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentRunItem_runId_invoiceId_key" ON "PaymentRunItem"("runId", "invoiceId");

