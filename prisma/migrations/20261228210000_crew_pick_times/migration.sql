-- CreateTable
CREATE TABLE "CrewPickTime" (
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
    CONSTRAINT "CrewPickTime_pickId_fkey" FOREIGN KEY ("pickId") REFERENCES "CrewPlanPick" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CrewPickTime_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "CrewPickTime_status_idx" ON "CrewPickTime"("status");

-- CreateIndex
CREATE UNIQUE INDEX "CrewPickTime_pickId_date_key" ON "CrewPickTime"("pickId", "date");

