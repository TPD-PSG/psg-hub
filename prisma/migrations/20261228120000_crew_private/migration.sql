-- CreateTable
CREATE TABLE "CrewPrivate" (
    "crewId" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "sealed" TEXT NOT NULL,
    "passportExpiry" DATETIME,
    "updatedById" INTEGER,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CrewPrivate_crewId_fkey" FOREIGN KEY ("crewId") REFERENCES "Crew" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CrewPrivate_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CrewPrivateLog" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "crewId" INTEGER NOT NULL,
    "userId" INTEGER,
    "action" TEXT NOT NULL,
    "detail" TEXT,
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CrewPrivateLog_crewId_fkey" FOREIGN KEY ("crewId") REFERENCES "Crew" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CrewPrivateLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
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
    CONSTRAINT "Crew_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Crew_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Crew" ("company", "createdAt", "discipline", "email", "id", "insuranceCoverType", "insuranceExpiry", "insurancePolicyNo", "insuranceProvider", "isFreelance", "name", "notes", "phone", "skills", "updatedAt", "userId", "workerType", "worksFor") SELECT "company", "createdAt", "discipline", "email", "id", "insuranceCoverType", "insuranceExpiry", "insurancePolicyNo", "insuranceProvider", "isFreelance", "name", "notes", "phone", "skills", "updatedAt", "userId", "workerType", "worksFor" FROM "Crew";
DROP TABLE "Crew";
ALTER TABLE "new_Crew" RENAME TO "Crew";
CREATE UNIQUE INDEX "Crew_userId_key" ON "Crew"("userId");
CREATE UNIQUE INDEX "Crew_supplierId_key" ON "Crew"("supplierId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "CrewPrivateLog_crewId_at_idx" ON "CrewPrivateLog"("crewId", "at");

