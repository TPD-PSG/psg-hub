-- CreateTable
CREATE TABLE "CrewQualification" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "crewId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "number" TEXT,
    "issuedAt" DATETIME,
    "expiresAt" DATETIME,
    "fileName" TEXT,
    "mime" TEXT,
    "fileKey" TEXT,
    "data" TEXT NOT NULL DEFAULT '',
    "addedById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CrewQualification_crewId_fkey" FOREIGN KEY ("crewId") REFERENCES "Crew" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CrewQualification_addedById_fkey" FOREIGN KEY ("addedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CrewUnavailable" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "crewId" INTEGER NOT NULL,
    "startDate" DATETIME NOT NULL,
    "endDate" DATETIME NOT NULL,
    "reason" TEXT,
    "addedById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CrewUnavailable_crewId_fkey" FOREIGN KEY ("crewId") REFERENCES "Crew" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CrewUnavailable_addedById_fkey" FOREIGN KEY ("addedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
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
    CONSTRAINT "Crew_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Crew" ("company", "createdAt", "discipline", "email", "id", "insuranceCoverType", "insuranceExpiry", "insurancePolicyNo", "insuranceProvider", "isFreelance", "name", "notes", "phone", "updatedAt", "userId", "workerType", "worksFor") SELECT "company", "createdAt", "discipline", "email", "id", "insuranceCoverType", "insuranceExpiry", "insurancePolicyNo", "insuranceProvider", "isFreelance", "name", "notes", "phone", "updatedAt", "userId", "workerType", "worksFor" FROM "Crew";
DROP TABLE "Crew";
ALTER TABLE "new_Crew" RENAME TO "Crew";
CREATE UNIQUE INDEX "Crew_userId_key" ON "Crew"("userId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "CrewQualification_crewId_idx" ON "CrewQualification"("crewId");

-- CreateIndex
CREATE INDEX "CrewQualification_expiresAt_idx" ON "CrewQualification"("expiresAt");

-- CreateIndex
CREATE INDEX "CrewUnavailable_crewId_startDate_idx" ON "CrewUnavailable"("crewId", "startDate");

