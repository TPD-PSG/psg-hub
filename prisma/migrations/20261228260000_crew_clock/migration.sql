-- CreateTable
CREATE TABLE "CrewClock" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "pickId" INTEGER NOT NULL,
    "date" TEXT NOT NULL,
    "inAt" DATETIME NOT NULL,
    "inTime" TEXT NOT NULL,
    "inLat" REAL,
    "inLng" REAL,
    "inAccuracy" REAL,
    "inNoLocation" BOOLEAN NOT NULL DEFAULT false,
    "outAt" DATETIME,
    "outTime" TEXT,
    "outLat" REAL,
    "outLng" REAL,
    "outAccuracy" REAL,
    "outNoLocation" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CrewClock_pickId_fkey" FOREIGN KEY ("pickId") REFERENCES "CrewPlanPick" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "CrewClock_pickId_date_key" ON "CrewClock"("pickId", "date");

