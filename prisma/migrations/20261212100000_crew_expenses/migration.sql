-- Crew expenses (6 Dec 2026): claims from crew, checked by crewing or finance, sheets per Flex job number
ALTER TABLE "RentalHire" ADD COLUMN "flexNumber" TEXT;
ALTER TABLE "CrewJob" ADD COLUMN "flexNumber" TEXT;

CREATE TABLE "CrewExpense" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "crewId" INTEGER NOT NULL,
    "offerId" INTEGER,
    "productionId" INTEGER,
    "hireId" INTEGER,
    "flexNumber" TEXT,
    "shift" TEXT,
    "date" DATETIME,
    "kind" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "fromPlace" TEXT,
    "toPlace" TEXT,
    "miles" REAL,
    "returnTrip" BOOLEAN NOT NULL DEFAULT false,
    "mileRate" REAL,
    "amount" REAL NOT NULL,
    "receiptName" TEXT,
    "receiptMime" TEXT,
    "receiptKey" TEXT,
    "receiptData" TEXT,
    "status" TEXT NOT NULL DEFAULT 'submitted',
    "checkNote" TEXT,
    "checkedById" INTEGER,
    "checkedAt" DATETIME,
    "source" TEXT NOT NULL DEFAULT 'crew',
    "addedById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CrewExpense_crewId_fkey" FOREIGN KEY ("crewId") REFERENCES "Crew" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CrewExpense_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "CrewOffer" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CrewExpense_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CrewExpense_hireId_fkey" FOREIGN KEY ("hireId") REFERENCES "RentalHire" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CrewExpense_checkedById_fkey" FOREIGN KEY ("checkedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CrewExpense_addedById_fkey" FOREIGN KEY ("addedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "CrewExpense_crewId_idx" ON "CrewExpense"("crewId");
CREATE INDEX "CrewExpense_offerId_idx" ON "CrewExpense"("offerId");
CREATE INDEX "CrewExpense_flexNumber_idx" ON "CrewExpense"("flexNumber");
CREATE INDEX "CrewExpense_status_idx" ON "CrewExpense"("status");
