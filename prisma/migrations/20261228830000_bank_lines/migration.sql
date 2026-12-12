-- Money in from the Wise bank feed (13 Dec 2026)
-- CreateTable
CREATE TABLE "BankLine" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "source" TEXT NOT NULL DEFAULT 'wise',
    "externalId" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "date" DATETIME NOT NULL,
    "amount" REAL NOT NULL,
    "counterparty" TEXT,
    "reference" TEXT,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'new',
    "invoiceId" INTEGER,
    "paymentId" INTEGER,
    "byId" INTEGER,
    "doneAt" DATETIME,
    CONSTRAINT "BankLine_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "CompanyInvoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "BankLine_externalId_key" ON "BankLine"("externalId");

-- CreateIndex
CREATE INDEX "BankLine_status_date_idx" ON "BankLine"("status", "date");

