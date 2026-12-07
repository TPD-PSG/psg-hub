-- AlterTable
ALTER TABLE "CrewPayRate" ADD COLUMN "halfDayRate" REAL;
ALTER TABLE "CrewPayRate" ADD COLUMN "hourRate" REAL;
ALTER TABLE "CrewPayRate" ADD COLUMN "minHours" REAL;
ALTER TABLE "CrewPayRate" ADD COLUMN "overtimeAfter" REAL;
ALTER TABLE "CrewPayRate" ADD COLUMN "overtimeRate" REAL;

-- CreateTable
CREATE TABLE "CrewPersonRate" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "crewId" INTEGER NOT NULL,
    "position" TEXT,
    "key" TEXT NOT NULL DEFAULT '',
    "dayRate" REAL NOT NULL,
    "halfDayRate" REAL,
    "hourRate" REAL,
    "notes" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "setById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CrewPersonRate_crewId_fkey" FOREIGN KEY ("crewId") REFERENCES "Crew" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CrewPersonRate_setById_fkey" FOREIGN KEY ("setById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Crew" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "discipline" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "company" TEXT,
    "isFreelance" BOOLEAN NOT NULL DEFAULT true,
    "insuranceProvider" TEXT,
    "insurancePolicyNo" TEXT,
    "insuranceExpiry" DATETIME,
    "insuranceCoverType" TEXT,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "workerType" TEXT NOT NULL DEFAULT 'freelancer',
    "worksFor" TEXT NOT NULL DEFAULT 'psg',
    "userId" INTEGER,
    "skills" TEXT NOT NULL DEFAULT '[]',
    "supplierId" INTEGER,
    "ir35Status" TEXT,
    "ir35ReviewedAt" DATETIME,
    "ir35Factors" TEXT NOT NULL DEFAULT '{}',
    "ir35Notes" TEXT,
    "ir35ById" INTEGER,
    "detailsToken" TEXT,
    "detailsUntil" DATETIME,
    CONSTRAINT "Crew_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Crew_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Crew_ir35ById_fkey" FOREIGN KEY ("ir35ById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Crew" ("company", "createdAt", "detailsToken", "detailsUntil", "discipline", "email", "id", "insuranceCoverType", "insuranceExpiry", "insurancePolicyNo", "insuranceProvider", "isFreelance", "name", "notes", "phone", "skills", "supplierId", "updatedAt", "userId", "workerType", "worksFor") SELECT "company", "createdAt", "detailsToken", "detailsUntil", "discipline", "email", "id", "insuranceCoverType", "insuranceExpiry", "insurancePolicyNo", "insuranceProvider", "isFreelance", "name", "notes", "phone", "skills", "supplierId", "updatedAt", "userId", "workerType", "worksFor" FROM "Crew";
DROP TABLE "Crew";
ALTER TABLE "new_Crew" RENAME TO "Crew";
CREATE UNIQUE INDEX "Crew_userId_key" ON "Crew"("userId");
CREATE UNIQUE INDEX "Crew_supplierId_key" ON "Crew"("supplierId");
CREATE UNIQUE INDEX "Crew_detailsToken_key" ON "Crew"("detailsToken");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "CrewPersonRate_crewId_key_key" ON "CrewPersonRate"("crewId", "key");

