-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_CrewJob" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "hireId" INTEGER,
    "productionId" INTEGER,
    "role" TEXT NOT NULL,
    "date" DATETIME NOT NULL,
    "callTime" TEXT,
    "endTime" TEXT,
    "places" INTEGER NOT NULL DEFAULT 1,
    "payRate" REAL,
    "payUnit" TEXT NOT NULL DEFAULT 'day',
    "hours" REAL,
    "chargeRate" REAL,
    "location" TEXT,
    "notes" TEXT,
    "sectionId" INTEGER,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "costerId" INTEGER,
    "costerRowId" TEXT,
    "runDays" TEXT,
    CONSTRAINT "CrewJob_hireId_fkey" FOREIGN KEY ("hireId") REFERENCES "RentalHire" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CrewJob_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CrewJob_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "RentalHireSection" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CrewJob_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CrewJob_costerId_fkey" FOREIGN KEY ("costerId") REFERENCES "StaffingCoster" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_CrewJob" ("callTime", "chargeRate", "createdAt", "createdById", "date", "endTime", "hireId", "hours", "id", "location", "notes", "payRate", "payUnit", "places", "productionId", "role", "sectionId", "updatedAt") SELECT "callTime", "chargeRate", "createdAt", "createdById", "date", "endTime", "hireId", "hours", "id", "location", "notes", "payRate", "payUnit", "places", "productionId", "role", "sectionId", "updatedAt" FROM "CrewJob";
DROP TABLE "CrewJob";
ALTER TABLE "new_CrewJob" RENAME TO "CrewJob";
CREATE INDEX "CrewJob_hireId_idx" ON "CrewJob"("hireId");
CREATE INDEX "CrewJob_costerId_idx" ON "CrewJob"("costerId");
CREATE INDEX "CrewJob_productionId_idx" ON "CrewJob"("productionId");
CREATE INDEX "CrewJob_date_idx" ON "CrewJob"("date");
CREATE TABLE "new_ProductionCrew" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "crewId" INTEGER NOT NULL,
    "productionId" INTEGER NOT NULL,
    "role" TEXT,
    "startDate" DATETIME,
    "endDate" DATETIME,
    "dayRate" REAL,
    "notes" TEXT,
    "bookedVia" TEXT NOT NULL DEFAULT 'psg',
    "viaCompany" TEXT,
    "costerId" INTEGER,
    "costerRowId" TEXT,
    "runDays" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ProductionCrew_crewId_fkey" FOREIGN KEY ("crewId") REFERENCES "Crew" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ProductionCrew_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ProductionCrew_costerId_fkey" FOREIGN KEY ("costerId") REFERENCES "StaffingCoster" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_ProductionCrew" ("bookedVia", "createdAt", "crewId", "dayRate", "endDate", "id", "notes", "productionId", "role", "startDate", "updatedAt", "viaCompany") SELECT "bookedVia", "createdAt", "crewId", "dayRate", "endDate", "id", "notes", "productionId", "role", "startDate", "updatedAt", "viaCompany" FROM "ProductionCrew";
DROP TABLE "ProductionCrew";
ALTER TABLE "new_ProductionCrew" RENAME TO "ProductionCrew";
CREATE INDEX "ProductionCrew_costerId_idx" ON "ProductionCrew"("costerId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

