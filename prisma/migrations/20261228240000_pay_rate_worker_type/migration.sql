-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_CrewPayRate" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "position" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "workerType" TEXT NOT NULL DEFAULT 'freelancer',
    "dayRate" REAL NOT NULL,
    "halfDayRate" REAL,
    "hourRate" REAL,
    "overtimeAfter" REAL,
    "overtimeRate" REAL,
    "minHours" REAL,
    "notes" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_CrewPayRate" ("createdAt", "dayRate", "halfDayRate", "hourRate", "id", "key", "minHours", "notes", "overtimeAfter", "overtimeRate", "position", "sortOrder", "updatedAt") SELECT "createdAt", "dayRate", "halfDayRate", "hourRate", "id", "key", "minHours", "notes", "overtimeAfter", "overtimeRate", "position", "sortOrder", "updatedAt" FROM "CrewPayRate";
DROP TABLE "CrewPayRate";
ALTER TABLE "new_CrewPayRate" RENAME TO "CrewPayRate";
CREATE UNIQUE INDEX "CrewPayRate_key_key" ON "CrewPayRate"("key");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

