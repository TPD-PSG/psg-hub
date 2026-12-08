-- AlterTable
ALTER TABLE "RentalHireCharge" ADD COLUMN "crewEnd" TEXT;
ALTER TABLE "RentalHireCharge" ADD COLUMN "crewStart" TEXT;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_RentalHire" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "entityId" INTEGER NOT NULL,
    "number" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "clientName" TEXT,
    "clientEmail" TEXT,
    "clientId" INTEGER,
    "requestedAt" DATETIME,
    "acceptedAt" DATETIME,
    "acceptedBy" TEXT,
    "acceptedVersion" INTEGER,
    "copiedFrom" TEXT,
    "flexNumber" TEXT,
    "productionId" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'quote',
    "outDate" DATETIME NOT NULL,
    "returnDate" DATETIME NOT NULL,
    "notes" TEXT,
    "chargeDays" REAL,
    "rateBasis" TEXT,
    "chargeWeeks" REAL,
    "discountPct" REAL,
    "vatRate" REAL NOT NULL DEFAULT 20,
    "paymentTerms" TEXT,
    "customerPo" TEXT,
    "delivery" TEXT,
    "deliveryTo" TEXT,
    "validUntil" DATETIME,
    "terms" TEXT,
    "quoteSentAt" DATETIME,
    "pdfDetail" TEXT NOT NULL DEFAULT 'lines',
    "kind" TEXT NOT NULL DEFAULT 'hire',
    "invoiceId" INTEGER,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RentalHire_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RentalHire_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "RentalHire_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "RentalHire_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "CompanyInvoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "RentalHire_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_RentalHire" ("acceptedAt", "acceptedBy", "acceptedVersion", "chargeDays", "chargeWeeks", "clientEmail", "clientId", "clientName", "copiedFrom", "createdAt", "createdById", "customerPo", "delivery", "deliveryTo", "discountPct", "entityId", "flexNumber", "id", "invoiceId", "notes", "number", "outDate", "paymentTerms", "pdfDetail", "productionId", "quoteSentAt", "rateBasis", "requestedAt", "returnDate", "status", "terms", "title", "updatedAt", "validUntil", "vatRate") SELECT "acceptedAt", "acceptedBy", "acceptedVersion", "chargeDays", "chargeWeeks", "clientEmail", "clientId", "clientName", "copiedFrom", "createdAt", "createdById", "customerPo", "delivery", "deliveryTo", "discountPct", "entityId", "flexNumber", "id", "invoiceId", "notes", "number", "outDate", "paymentTerms", "pdfDetail", "productionId", "quoteSentAt", "rateBasis", "requestedAt", "returnDate", "status", "terms", "title", "updatedAt", "validUntil", "vatRate" FROM "RentalHire";
DROP TABLE "RentalHire";
ALTER TABLE "new_RentalHire" RENAME TO "RentalHire";
CREATE UNIQUE INDEX "RentalHire_number_key" ON "RentalHire"("number");
CREATE UNIQUE INDEX "RentalHire_invoiceId_key" ON "RentalHire"("invoiceId");
CREATE INDEX "RentalHire_entityId_outDate_idx" ON "RentalHire"("entityId", "outDate");
CREATE INDEX "RentalHire_productionId_idx" ON "RentalHire"("productionId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

