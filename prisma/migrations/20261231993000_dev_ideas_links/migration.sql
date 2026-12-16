-- CreateTable
CREATE TABLE "DevAppLink" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "fromAppId" INTEGER NOT NULL,
    "toAppId" INTEGER NOT NULL,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DevAppLink_fromAppId_fkey" FOREIGN KEY ("fromAppId") REFERENCES "DevApp" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DevAppLink_toAppId_fkey" FOREIGN KEY ("toAppId") REFERENCES "DevApp" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DevIdea" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "appId" INTEGER,
    "title" TEXT NOT NULL,
    "detail" TEXT,
    "fromUserId" INTEGER,
    "fromName" TEXT,
    "fit" INTEGER,
    "effort" INTEGER,
    "revenue" INTEGER,
    "decision" TEXT NOT NULL DEFAULT 'new',
    "decisionNote" TEXT,
    "decidedBy" TEXT,
    "decidedAt" DATETIME,
    "roadmapItemId" INTEGER,
    "newAppId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DevIdea_appId_fkey" FOREIGN KEY ("appId") REFERENCES "DevApp" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "DevIdea_newAppId_fkey" FOREIGN KEY ("newAppId") REFERENCES "DevApp" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_DevWorkItem" (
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
    "affects" TEXT NOT NULL DEFAULT '[]',
    CONSTRAINT "DevWorkItem_appId_fkey" FOREIGN KEY ("appId") REFERENCES "DevApp" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DevWorkItem_roadmapItemId_fkey" FOREIGN KEY ("roadmapItemId") REFERENCES "DevRoadmapItem" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_DevWorkItem" ("actualWeeks", "appId", "brief", "createdAt", "createdBy", "doneAt", "estimateWeeks", "id", "note", "plannedWeek", "roadmapItemId", "sortOrder", "source", "stageNo", "stageOf", "startedAt", "status", "title", "updatedAt") SELECT "actualWeeks", "appId", "brief", "createdAt", "createdBy", "doneAt", "estimateWeeks", "id", "note", "plannedWeek", "roadmapItemId", "sortOrder", "source", "stageNo", "stageOf", "startedAt", "status", "title", "updatedAt" FROM "DevWorkItem";
DROP TABLE "DevWorkItem";
ALTER TABLE "new_DevWorkItem" RENAME TO "DevWorkItem";
CREATE INDEX "DevWorkItem_appId_status_sortOrder_idx" ON "DevWorkItem"("appId", "status", "sortOrder");
CREATE INDEX "DevWorkItem_plannedWeek_idx" ON "DevWorkItem"("plannedWeek");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "DevAppLink_fromAppId_toAppId_key" ON "DevAppLink"("fromAppId", "toAppId");

-- CreateIndex
CREATE INDEX "DevIdea_decision_createdAt_idx" ON "DevIdea"("decision", "createdAt");


-- Data: the build plan's links between apps (lib/devAppsCore.ts DEV_LINKS), by app key
INSERT OR IGNORE INTO "DevAppLink" ("fromAppId", "toAppId", "note") SELECT f."id", t."id", 'ticket buyers order from their booking' FROM "DevApp" f, "DevApp" t WHERE f."key" = 'ticketnest' AND t."key" = 'the-foyer';
INSERT OR IGNORE INTO "DevAppLink" ("fromAppId", "toAppId", "note") SELECT f."id", t."id", 'orders lead to supporters' FROM "DevApp" f, "DevApp" t WHERE f."key" = 'the-foyer' AND t."key" = 'friend-of-the-house';
INSERT OR IGNORE INTO "DevAppLink" ("fromAppId", "toAppId", "note") SELECT f."id", t."id", 'passes for volunteers' FROM "DevApp" f, "DevApp" t WHERE f."key" = 'the-laminate' AND t."key" = 'crew-tent';
INSERT OR IGNORE INTO "DevAppLink" ("fromAppId", "toAppId", "note") SELECT f."id", t."id", 'passes for traders' FROM "DevApp" f, "DevApp" t WHERE f."key" = 'the-laminate' AND t."key" = 'pitch-list';
INSERT OR IGNORE INTO "DevAppLink" ("fromAppId", "toAppId", "note") SELECT f."id", t."id", 'passes for guest lists' FROM "DevApp" f, "DevApp" t WHERE f."key" = 'the-laminate' AND t."key" = 'ticketnest';
INSERT OR IGNORE INTO "DevAppLink" ("fromAppId", "toAppId", "note") SELECT f."id", t."id", 'shows pitches on the site map' FROM "DevApp" f, "DevApp" t WHERE f."key" = 'fieldguide' AND t."key" = 'pitch-list';
INSERT OR IGNORE INTO "DevAppLink" ("fromAppId", "toAppId", "note") SELECT f."id", t."id", 'shows volunteer posts on the site map' FROM "DevApp" f, "DevApp" t WHERE f."key" = 'fieldguide' AND t."key" = 'crew-tent';
INSERT OR IGNORE INTO "DevAppLink" ("fromAppId", "toAppId", "note") SELECT f."id", t."id", 'runs inspections through Show Ready' FROM "DevApp" f, "DevApp" t WHERE f."key" = 'prep-bay' AND t."key" = 'show-ready';
INSERT OR IGNORE INTO "DevAppLink" ("fromAppId", "toAppId", "note") SELECT f."id", t."id", 'deliveries through Nightrun' FROM "DevApp" f, "DevApp" t WHERE f."key" = 'prep-bay' AND t."key" = 'nightrun';
INSERT OR IGNORE INTO "DevAppLink" ("fromAppId", "toAppId", "note") SELECT f."id", t."id", 'feeds hours on site into crew profiles' FROM "DevApp" f, "DevApp" t WHERE f."key" = 'stage-door' AND t."key" = 'psg-hub';
