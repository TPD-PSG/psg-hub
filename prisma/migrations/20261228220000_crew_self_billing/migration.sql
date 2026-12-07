-- CreateTable
CREATE TABLE "CrewSelfBillAgreement" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "crewId" INTEGER NOT NULL,
    "userId" INTEGER,
    "wording" TEXT NOT NULL,
    "wordingVersion" TEXT NOT NULL,
    "signedName" TEXT NOT NULL,
    "signedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vatRegistered" BOOLEAN NOT NULL DEFAULT false,
    "vatNumber" TEXT,
    CONSTRAINT "CrewSelfBillAgreement_crewId_fkey" FOREIGN KEY ("crewId") REFERENCES "Crew" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CrewSelfBillAgreement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_CrewExpense" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "crewId" INTEGER NOT NULL,
    "offerId" INTEGER,
    "pickId" INTEGER,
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
    "hireCostId" INTEGER,
    "salesInvoiceId" INTEGER,
    "rechargedAt" DATETIME,
    "crewInvoiceId" INTEGER,
    "selfBillId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CrewExpense_crewId_fkey" FOREIGN KEY ("crewId") REFERENCES "Crew" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CrewExpense_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "CrewOffer" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CrewExpense_pickId_fkey" FOREIGN KEY ("pickId") REFERENCES "CrewPlanPick" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CrewExpense_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CrewExpense_hireId_fkey" FOREIGN KEY ("hireId") REFERENCES "RentalHire" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CrewExpense_checkedById_fkey" FOREIGN KEY ("checkedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CrewExpense_addedById_fkey" FOREIGN KEY ("addedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CrewExpense_hireCostId_fkey" FOREIGN KEY ("hireCostId") REFERENCES "RentalHireCost" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CrewExpense_salesInvoiceId_fkey" FOREIGN KEY ("salesInvoiceId") REFERENCES "CompanyInvoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CrewExpense_crewInvoiceId_fkey" FOREIGN KEY ("crewInvoiceId") REFERENCES "EmailedInvoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CrewExpense_selfBillId_fkey" FOREIGN KEY ("selfBillId") REFERENCES "CompanyInvoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_CrewExpense" ("addedById", "amount", "checkNote", "checkedAt", "checkedById", "createdAt", "crewId", "crewInvoiceId", "date", "description", "flexNumber", "fromPlace", "hireCostId", "hireId", "id", "kind", "mileRate", "miles", "offerId", "pickId", "productionId", "receiptData", "receiptKey", "receiptMime", "receiptName", "rechargedAt", "returnTrip", "salesInvoiceId", "shift", "source", "status", "toPlace", "updatedAt") SELECT "addedById", "amount", "checkNote", "checkedAt", "checkedById", "createdAt", "crewId", "crewInvoiceId", "date", "description", "flexNumber", "fromPlace", "hireCostId", "hireId", "id", "kind", "mileRate", "miles", "offerId", "pickId", "productionId", "receiptData", "receiptKey", "receiptMime", "receiptName", "rechargedAt", "returnTrip", "salesInvoiceId", "shift", "source", "status", "toPlace", "updatedAt" FROM "CrewExpense";
DROP TABLE "CrewExpense";
ALTER TABLE "new_CrewExpense" RENAME TO "CrewExpense";
CREATE UNIQUE INDEX "CrewExpense_hireCostId_key" ON "CrewExpense"("hireCostId");
CREATE INDEX "CrewExpense_crewId_idx" ON "CrewExpense"("crewId");
CREATE INDEX "CrewExpense_offerId_idx" ON "CrewExpense"("offerId");
CREATE INDEX "CrewExpense_pickId_idx" ON "CrewExpense"("pickId");
CREATE INDEX "CrewExpense_flexNumber_idx" ON "CrewExpense"("flexNumber");
CREATE INDEX "CrewExpense_status_idx" ON "CrewExpense"("status");
CREATE TABLE "new_CrewPickTime" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "pickId" INTEGER NOT NULL,
    "date" TEXT NOT NULL,
    "call" TEXT NOT NULL,
    "end" TEXT NOT NULL,
    "splitCall" TEXT,
    "splitEnd" TEXT,
    "status" TEXT NOT NULL,
    "note" TEXT,
    "sentAt" DATETIME,
    "confirmedById" INTEGER,
    "confirmedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "selfBillId" INTEGER,
    CONSTRAINT "CrewPickTime_pickId_fkey" FOREIGN KEY ("pickId") REFERENCES "CrewPlanPick" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CrewPickTime_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CrewPickTime_selfBillId_fkey" FOREIGN KEY ("selfBillId") REFERENCES "CompanyInvoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_CrewPickTime" ("call", "confirmedAt", "confirmedById", "createdAt", "date", "end", "id", "note", "pickId", "sentAt", "splitCall", "splitEnd", "status", "updatedAt") SELECT "call", "confirmedAt", "confirmedById", "createdAt", "date", "end", "id", "note", "pickId", "sentAt", "splitCall", "splitEnd", "status", "updatedAt" FROM "CrewPickTime";
DROP TABLE "CrewPickTime";
ALTER TABLE "new_CrewPickTime" RENAME TO "CrewPickTime";
CREATE INDEX "CrewPickTime_status_idx" ON "CrewPickTime"("status");
CREATE UNIQUE INDEX "CrewPickTime_pickId_date_key" ON "CrewPickTime"("pickId", "date");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "CrewSelfBillAgreement_crewId_signedAt_idx" ON "CrewSelfBillAgreement"("crewId", "signedAt");

