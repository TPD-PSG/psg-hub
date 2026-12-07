-- CreateTable
CREATE TABLE "CrewRating" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "planId" INTEGER NOT NULL,
    "pickId" INTEGER NOT NULL,
    "crewId" INTEGER NOT NULL,
    "score" INTEGER NOT NULL,
    "note" TEXT,
    "byKey" TEXT NOT NULL,
    "byName" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CrewRating_planId_fkey" FOREIGN KEY ("planId") REFERENCES "CrewPlan" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CrewRating_pickId_fkey" FOREIGN KEY ("pickId") REFERENCES "CrewPlanPick" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CrewRating_crewId_fkey" FOREIGN KEY ("crewId") REFERENCES "Crew" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "CrewRating_crewId_idx" ON "CrewRating"("crewId");

-- CreateIndex
CREATE UNIQUE INDEX "CrewRating_pickId_byKey_key" ON "CrewRating"("pickId", "byKey");

