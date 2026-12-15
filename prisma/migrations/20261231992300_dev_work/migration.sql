-- Apps development stage 3 (15 Dec 2026): work items with build briefs. New table only.
-- CreateTable
CREATE TABLE "DevWorkItem" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "appId" INTEGER NOT NULL,
    "roadmapItemId" INTEGER,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'to_plan',
    "brief" TEXT,
    "stageNo" INTEGER,
    "stageOf" INTEGER,
    "plannedWeek" DATETIME,
    "estimateWeeks" REAL,
    "actualWeeks" REAL,
    "startedAt" DATETIME,
    "doneAt" DATETIME,
    "note" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "source" TEXT NOT NULL DEFAULT 'hub',
    "createdBy" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DevWorkItem_appId_fkey" FOREIGN KEY ("appId") REFERENCES "DevApp" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DevWorkItem_roadmapItemId_fkey" FOREIGN KEY ("roadmapItemId") REFERENCES "DevRoadmapItem" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "DevWorkItem_appId_status_sortOrder_idx" ON "DevWorkItem"("appId", "status", "sortOrder");

-- CreateIndex
CREATE INDEX "DevWorkItem_plannedWeek_idx" ON "DevWorkItem"("plannedWeek");

