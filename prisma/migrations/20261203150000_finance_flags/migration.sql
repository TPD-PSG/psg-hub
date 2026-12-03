-- CreateTable
CREATE TABLE "FinanceFlag" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "key" TEXT NOT NULL,
    "entityId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "hireId" INTEGER NOT NULL,
    "crewOfferId" INTEGER,
    "subHireId" INTEGER,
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
    CONSTRAINT "FinanceFlag_flaggedById_fkey" FOREIGN KEY ("flaggedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "FinanceFlag_doneById_fkey" FOREIGN KEY ("doneById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "FinanceFlag_key_key" ON "FinanceFlag"("key");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceFlag_crewOfferId_key" ON "FinanceFlag"("crewOfferId");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceFlag_subHireId_key" ON "FinanceFlag"("subHireId");

-- CreateIndex
CREATE INDEX "FinanceFlag_entityId_status_idx" ON "FinanceFlag"("entityId", "status");

-- CreateIndex
CREATE INDEX "FinanceFlag_hireId_idx" ON "FinanceFlag"("hireId");

