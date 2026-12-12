-- Repeating invoices (13 Dec 2026)
-- CreateTable
CREATE TABLE "RecurringInvoice" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "clientId" INTEGER NOT NULL,
    "entityId" INTEGER,
    "description" TEXT NOT NULL,
    "reference" TEXT,
    "production" TEXT,
    "lines" TEXT NOT NULL,
    "every" TEXT NOT NULL,
    "nextDate" DATETIME NOT NULL,
    "endDate" DATETIME,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastMadeAt" DATETIME,
    "made" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "byId" INTEGER,
    CONSTRAINT "RecurringInvoice_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "RecurringInvoice_active_nextDate_idx" ON "RecurringInvoice"("active", "nextDate");
-- The invoices each one made (a plain added column, not a table rebuild)
ALTER TABLE "CompanyInvoice" ADD COLUMN "recurringId" INTEGER REFERENCES "RecurringInvoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
