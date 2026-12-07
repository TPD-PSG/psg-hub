-- CreateTable
CREATE TABLE "CrewSafetyOverride" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "planId" INTEGER NOT NULL,
    "crewId" INTEGER,
    "userId" INTEGER,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "warnings" TEXT NOT NULL,
    "reason" TEXT,
    "byId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CrewSafetyOverride_planId_fkey" FOREIGN KEY ("planId") REFERENCES "CrewPlan" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CrewSafetyOverride_byId_fkey" FOREIGN KEY ("byId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "CrewSafetyOverride_planId_idx" ON "CrewSafetyOverride"("planId");

