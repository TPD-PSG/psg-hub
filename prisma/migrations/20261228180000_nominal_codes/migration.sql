-- AlterTable
ALTER TABLE "CompanyInvoice" ADD COLUMN "nominalCode" TEXT;

-- AlterTable
ALTER TABLE "CompanyInvoiceLine" ADD COLUMN "nominalCode" TEXT;

-- AlterTable
ALTER TABLE "Supplier" ADD COLUMN "defaultNominal" TEXT;

-- CreateTable
CREATE TABLE "NominalCode" (
    "code" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" DATETIME NOT NULL
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_ProductionExpense" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "production" TEXT,
    "productionId" INTEGER,
    "submittedByUserId" INTEGER,
    "category" TEXT NOT NULL DEFAULT 'misc',
    "description" TEXT NOT NULL,
    "supplier" TEXT,
    "netAmount" REAL NOT NULL DEFAULT 0,
    "vatAmount" REAL NOT NULL DEFAULT 0,
    "date" DATETIME,
    "paymentMethod" TEXT DEFAULT 'to_pay',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "reference" TEXT,
    "notes" TEXT,
    "invoicedToClient" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "nominalCode" TEXT,
    "paidAt" DATETIME,
    "sageExportId" INTEGER,
    CONSTRAINT "ProductionExpense_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ProductionExpense_submittedByUserId_fkey" FOREIGN KEY ("submittedByUserId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ProductionExpense_sageExportId_fkey" FOREIGN KEY ("sageExportId") REFERENCES "SageExport" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_ProductionExpense" ("category", "createdAt", "date", "description", "id", "invoicedToClient", "netAmount", "notes", "paymentMethod", "production", "productionId", "reference", "status", "submittedByUserId", "supplier", "updatedAt", "vatAmount") SELECT "category", "createdAt", "date", "description", "id", "invoicedToClient", "netAmount", "notes", "paymentMethod", "production", "productionId", "reference", "status", "submittedByUserId", "supplier", "updatedAt", "vatAmount" FROM "ProductionExpense";
DROP TABLE "ProductionExpense";
ALTER TABLE "new_ProductionExpense" RENAME TO "ProductionExpense";
CREATE TABLE "new_SageExport" (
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
    "expenses" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "SageExport_byId_fkey" FOREIGN KEY ("byId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "SageExport_undoneById_fkey" FOREIGN KEY ("undoneById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_SageExport" ("byId", "createdAt", "csv", "id", "invoices", "payments", "rows", "summary", "undoneAt", "undoneById") SELECT "byId", "createdAt", "csv", "id", "invoices", "payments", "rows", "summary", "undoneAt", "undoneById" FROM "SageExport";
DROP TABLE "SageExport";
ALTER TABLE "new_SageExport" RENAME TO "SageExport";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;


-- Existing expenses take their category's default code (Toby, 7 Dec 2026). Already-paid ones keep paidAt empty,
-- so they never go to Sage (they're there already).
UPDATE "ProductionExpense" SET "nominalCode" = CASE "category"
  WHEN 'travel' THEN '7400' WHEN 'accommodation' THEN '7402' WHEN 'marketing' THEN '6201'
  WHEN 'props' THEN '5000' WHEN 'costume' THEN '5000' WHEN 'set' THEN '5000'
  WHEN 'equipment' THEN '7700' WHEN 'catering' THEN '7406' WHEN 'venue' THEN '7700' ELSE '6900' END;
