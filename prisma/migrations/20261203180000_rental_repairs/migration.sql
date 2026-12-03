-- CreateTable
CREATE TABLE "RentalCheck" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "productId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "label" TEXT,
    "intervalMonths" INTEGER NOT NULL DEFAULT 12,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RentalCheck_productId_fkey" FOREIGN KEY ("productId") REFERENCES "RentalProduct" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RentalCheckRecord" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "checkId" INTEGER NOT NULL,
    "unitId" INTEGER NOT NULL,
    "doneAt" DATETIME NOT NULL,
    "passed" BOOLEAN NOT NULL,
    "doneBy" TEXT NOT NULL,
    "notes" TEXT,
    "nextDue" DATETIME,
    "repairId" INTEGER,
    "recordedById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RentalCheckRecord_checkId_fkey" FOREIGN KEY ("checkId") REFERENCES "RentalCheck" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RentalCheckRecord_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "RentalUnit" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RentalCheckRecord_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RentalRepair" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "entityId" INTEGER NOT NULL,
    "unitId" INTEGER NOT NULL,
    "hireId" INTEGER,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "fault" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "where" TEXT NOT NULL DEFAULT 'in_house',
    "supplierId" INTEGER,
    "supplierName" TEXT,
    "sentAt" DATETIME,
    "backAt" DATETIME,
    "cost" REAL,
    "workDone" TEXT,
    "chargedAmount" REAL,
    "openedById" INTEGER,
    "closedById" INTEGER,
    "closedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RentalRepair_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RentalRepair_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "RentalUnit" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RentalRepair_hireId_fkey" FOREIGN KEY ("hireId") REFERENCES "RentalHire" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "RentalRepair_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "RentalRepair_openedById_fkey" FOREIGN KEY ("openedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "RentalRepair_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_FinanceFlag" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "key" TEXT NOT NULL,
    "entityId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "hireId" INTEGER,
    "crewOfferId" INTEGER,
    "subHireId" INTEGER,
    "repairId" INTEGER,
    "party" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "netAmount" REAL NOT NULL,
    "vatAmount" REAL NOT NULL DEFAULT 0,
    "dueDate" DATETIME,
    "details" TEXT,
    "status" TEXT NOT NULL DEFAULT 'open',
    "reference" TEXT,
    "notes" TEXT,
    "flaggedById" INTEGER,
    "flaggedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "doneById" INTEGER,
    "doneAt" DATETIME,
    CONSTRAINT "FinanceFlag_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "FinanceFlag_hireId_fkey" FOREIGN KEY ("hireId") REFERENCES "RentalHire" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "FinanceFlag_crewOfferId_fkey" FOREIGN KEY ("crewOfferId") REFERENCES "CrewOffer" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "FinanceFlag_subHireId_fkey" FOREIGN KEY ("subHireId") REFERENCES "RentalSubHire" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "FinanceFlag_repairId_fkey" FOREIGN KEY ("repairId") REFERENCES "RentalRepair" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "FinanceFlag_flaggedById_fkey" FOREIGN KEY ("flaggedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "FinanceFlag_doneById_fkey" FOREIGN KEY ("doneById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_FinanceFlag" ("crewOfferId", "description", "details", "doneAt", "doneById", "dueDate", "entityId", "flaggedAt", "flaggedById", "hireId", "id", "key", "kind", "netAmount", "notes", "party", "reference", "status", "subHireId", "vatAmount") SELECT "crewOfferId", "description", "details", "doneAt", "doneById", "dueDate", "entityId", "flaggedAt", "flaggedById", "hireId", "id", "key", "kind", "netAmount", "notes", "party", "reference", "status", "subHireId", "vatAmount" FROM "FinanceFlag";
DROP TABLE "FinanceFlag";
ALTER TABLE "new_FinanceFlag" RENAME TO "FinanceFlag";
CREATE UNIQUE INDEX "FinanceFlag_key_key" ON "FinanceFlag"("key");
CREATE UNIQUE INDEX "FinanceFlag_crewOfferId_key" ON "FinanceFlag"("crewOfferId");
CREATE UNIQUE INDEX "FinanceFlag_subHireId_key" ON "FinanceFlag"("subHireId");
CREATE UNIQUE INDEX "FinanceFlag_repairId_key" ON "FinanceFlag"("repairId");
CREATE INDEX "FinanceFlag_entityId_status_idx" ON "FinanceFlag"("entityId", "status");
CREATE INDEX "FinanceFlag_hireId_idx" ON "FinanceFlag"("hireId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "RentalCheck_productId_kind_label_key" ON "RentalCheck"("productId", "kind", "label");

-- CreateIndex
CREATE INDEX "RentalCheckRecord_unitId_checkId_doneAt_idx" ON "RentalCheckRecord"("unitId", "checkId", "doneAt");

-- CreateIndex
CREATE INDEX "RentalRepair_entityId_status_idx" ON "RentalRepair"("entityId", "status");

-- CreateIndex
CREATE INDEX "RentalRepair_unitId_idx" ON "RentalRepair"("unitId");

