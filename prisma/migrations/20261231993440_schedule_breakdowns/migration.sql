-- 17 Dec 2026 (Toby): a simple schedule breakdown per production: days × Morning/Afternoon/Evening/Overnight, rows kept as JSON
CREATE TABLE "ScheduleBreakdown" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "productionId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "overnight" BOOLEAN NOT NULL DEFAULT true,
    "rows" TEXT NOT NULL DEFAULT '[]',
    "updatedById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ScheduleBreakdown_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ScheduleBreakdown_productionId_idx" ON "ScheduleBreakdown"("productionId");
