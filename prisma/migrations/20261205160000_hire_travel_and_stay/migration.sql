-- CreateTable
CREATE TABLE "RentalHireCost" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "hireId" INTEGER NOT NULL,
    "sectionId" INTEGER,
    "kind" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "crewId" INTEGER,
    "who" TEXT,
    "hotelId" INTEGER,
    "date" DATETIME,
    "endDate" DATETIME,
    "quantity" REAL NOT NULL DEFAULT 1,
    "unitCost" REAL NOT NULL DEFAULT 0,
    "unitPrice" REAL,
    "supplierName" TEXT,
    "reference" TEXT,
    "status" TEXT NOT NULL DEFAULT 'needed',
    "notes" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RentalHireCost_hireId_fkey" FOREIGN KEY ("hireId") REFERENCES "RentalHire" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RentalHireCost_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "RentalHireSection" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "RentalHireCost_crewId_fkey" FOREIGN KEY ("crewId") REFERENCES "Crew" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "RentalHireCost_hotelId_fkey" FOREIGN KEY ("hotelId") REFERENCES "Hotel" ("id") ON DELETE SET NULL ON UPDATE CASCADE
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
    "costId" INTEGER,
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
    CONSTRAINT "FinanceFlag_costId_fkey" FOREIGN KEY ("costId") REFERENCES "RentalHireCost" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "FinanceFlag_flaggedById_fkey" FOREIGN KEY ("flaggedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "FinanceFlag_doneById_fkey" FOREIGN KEY ("doneById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_FinanceFlag" ("crewOfferId", "description", "details", "doneAt", "doneById", "dueDate", "entityId", "flaggedAt", "flaggedById", "hireId", "id", "key", "kind", "netAmount", "notes", "party", "reference", "repairId", "status", "subHireId", "vatAmount") SELECT "crewOfferId", "description", "details", "doneAt", "doneById", "dueDate", "entityId", "flaggedAt", "flaggedById", "hireId", "id", "key", "kind", "netAmount", "notes", "party", "reference", "repairId", "status", "subHireId", "vatAmount" FROM "FinanceFlag";
DROP TABLE "FinanceFlag";
ALTER TABLE "new_FinanceFlag" RENAME TO "FinanceFlag";
CREATE UNIQUE INDEX "FinanceFlag_key_key" ON "FinanceFlag"("key");
CREATE UNIQUE INDEX "FinanceFlag_crewOfferId_key" ON "FinanceFlag"("crewOfferId");
CREATE UNIQUE INDEX "FinanceFlag_subHireId_key" ON "FinanceFlag"("subHireId");
CREATE UNIQUE INDEX "FinanceFlag_repairId_key" ON "FinanceFlag"("repairId");
CREATE UNIQUE INDEX "FinanceFlag_costId_key" ON "FinanceFlag"("costId");
CREATE INDEX "FinanceFlag_entityId_status_idx" ON "FinanceFlag"("entityId", "status");
CREATE INDEX "FinanceFlag_hireId_idx" ON "FinanceFlag"("hireId");
CREATE TABLE "new_RentalHireCharge" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "hireId" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" REAL NOT NULL DEFAULT 1,
    "unitPrice" REAL NOT NULL DEFAULT 0,
    "unitCost" REAL,
    "sectionId" INTEGER,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "costId" INTEGER,
    "crewJobId" INTEGER,
    "crewRole" TEXT,
    "crewPeople" INTEGER,
    "crewDays" REAL,
    CONSTRAINT "RentalHireCharge_hireId_fkey" FOREIGN KEY ("hireId") REFERENCES "RentalHire" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RentalHireCharge_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "RentalHireSection" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "RentalHireCharge_costId_fkey" FOREIGN KEY ("costId") REFERENCES "RentalHireCost" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RentalHireCharge_crewJobId_fkey" FOREIGN KEY ("crewJobId") REFERENCES "CrewJob" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_RentalHireCharge" ("crewDays", "crewJobId", "crewPeople", "crewRole", "description", "hireId", "id", "quantity", "sectionId", "sortOrder", "unitCost", "unitPrice") SELECT "crewDays", "crewJobId", "crewPeople", "crewRole", "description", "hireId", "id", "quantity", "sectionId", "sortOrder", "unitCost", "unitPrice" FROM "RentalHireCharge";
DROP TABLE "RentalHireCharge";
ALTER TABLE "new_RentalHireCharge" RENAME TO "RentalHireCharge";
CREATE UNIQUE INDEX "RentalHireCharge_costId_key" ON "RentalHireCharge"("costId");
CREATE UNIQUE INDEX "RentalHireCharge_crewJobId_key" ON "RentalHireCharge"("crewJobId");
CREATE INDEX "RentalHireCharge_hireId_idx" ON "RentalHireCharge"("hireId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "RentalHireCost_hireId_idx" ON "RentalHireCost"("hireId");

-- CreateIndex
CREATE INDEX "RentalHireCost_crewId_idx" ON "RentalHireCost"("crewId");

