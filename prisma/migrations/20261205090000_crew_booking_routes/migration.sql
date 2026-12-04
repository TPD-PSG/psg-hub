-- CreateTable
CREATE TABLE "CrewPayRate" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "position" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "dayRate" REAL NOT NULL,
    "notes" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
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
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ProductionCrew_crewId_fkey" FOREIGN KEY ("crewId") REFERENCES "Crew" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ProductionCrew_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_ProductionCrew" ("createdAt", "crewId", "dayRate", "endDate", "id", "notes", "productionId", "role", "startDate", "updatedAt") SELECT "createdAt", "crewId", "dayRate", "endDate", "id", "notes", "productionId", "role", "startDate", "updatedAt" FROM "ProductionCrew";
DROP TABLE "ProductionCrew";
ALTER TABLE "new_ProductionCrew" RENAME TO "ProductionCrew";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "CrewPayRate_key_key" ON "CrewPayRate"("key");

