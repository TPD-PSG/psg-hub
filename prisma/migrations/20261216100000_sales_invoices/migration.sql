-- Finance (6 Dec 2026): proper sales invoices (number, lines, sent), credit notes, payments, bank details

-- AlterTable
ALTER TABLE "Entity" ADD COLUMN "bankAccountName" TEXT;
ALTER TABLE "Entity" ADD COLUMN "bankAccountNumber" TEXT;
ALTER TABLE "Entity" ADD COLUMN "bankIban" TEXT;
ALTER TABLE "Entity" ADD COLUMN "bankSortCode" TEXT;

-- CreateTable
CREATE TABLE "CompanyInvoiceLine" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "invoiceId" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" REAL NOT NULL DEFAULT 1,
    "unitPrice" REAL NOT NULL DEFAULT 0,
    "vatRate" REAL NOT NULL DEFAULT 20,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "CompanyInvoiceLine_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "CompanyInvoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "InvoicePayment" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "invoiceId" INTEGER NOT NULL,
    "amount" REAL NOT NULL,
    "paidOn" DATETIME NOT NULL,
    "method" TEXT,
    "note" TEXT,
    "byId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InvoicePayment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "CompanyInvoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "InvoicePayment_byId_fkey" FOREIGN KEY ("byId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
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
    CONSTRAINT "CompanyInvoice_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CompanyInvoice_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CompanyInvoice_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CompanyInvoice_creditForId_fkey" FOREIGN KEY ("creditForId") REFERENCES "CompanyInvoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_CompanyInvoice" ("clientId", "createdAt", "description", "dueDate", "entityId", "id", "issueDate", "netAmount", "notes", "paidAt", "party", "production", "reference", "status", "supplierId", "type", "updatedAt", "vatAmount") SELECT "clientId", "createdAt", "description", "dueDate", "entityId", "id", "issueDate", "netAmount", "notes", "paidAt", "party", "production", "reference", "status", "supplierId", "type", "updatedAt", "vatAmount" FROM "CompanyInvoice";
DROP TABLE "CompanyInvoice";
ALTER TABLE "new_CompanyInvoice" RENAME TO "CompanyInvoice";
CREATE UNIQUE INDEX "CompanyInvoice_number_key" ON "CompanyInvoice"("number");
CREATE INDEX "CompanyInvoice_type_status_idx" ON "CompanyInvoice"("type", "status");
CREATE INDEX "CompanyInvoice_clientId_idx" ON "CompanyInvoice"("clientId");
CREATE INDEX "CompanyInvoice_supplierId_idx" ON "CompanyInvoice"("supplierId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "CompanyInvoiceLine_invoiceId_idx" ON "CompanyInvoiceLine"("invoiceId");

-- CreateIndex
CREATE INDEX "InvoicePayment_invoiceId_idx" ON "InvoicePayment"("invoiceId");


-- Invoices already marked paid count as fully paid
UPDATE "CompanyInvoice" SET "paidAmount" = round("netAmount" + "vatAmount", 2) WHERE "status" = 'paid';
