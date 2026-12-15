-- Apps development stage 4 (15 Dec 2026): dev schedule blocks, closed weeks, Hub notices. New tables only.
-- CreateTable
CREATE TABLE "DevScheduleBlock" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "appId" INTEGER NOT NULL,
    "weekStart" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'planned',
    "note" TEXT,
    "workItemId" INTEGER,
    "source" TEXT NOT NULL DEFAULT 'hub',
    "createdBy" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DevScheduleBlock_appId_fkey" FOREIGN KEY ("appId") REFERENCES "DevApp" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DevScheduleBlock_workItemId_fkey" FOREIGN KEY ("workItemId") REFERENCES "DevWorkItem" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DevClosedWeek" (
    "weekStart" TEXT NOT NULL PRIMARY KEY,
    "reason" TEXT,
    "createdBy" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "HubNotice" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "title" TEXT NOT NULL,
    "reason" TEXT,
    "emergencies" TEXT,
    "startsOn" TEXT NOT NULL,
    "endsOn" TEXT NOT NULL,
    "freeze" BOOLEAN NOT NULL DEFAULT true,
    "postTeams" BOOLEAN NOT NULL DEFAULT true,
    "teamsPostedAt" DATETIME,
    "cancelledAt" DATETIME,
    "createdBy" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE INDEX "DevScheduleBlock_weekStart_idx" ON "DevScheduleBlock"("weekStart");

-- CreateIndex
CREATE UNIQUE INDEX "DevScheduleBlock_appId_weekStart_key" ON "DevScheduleBlock"("appId", "weekStart");

-- CreateIndex
CREATE INDEX "HubNotice_startsOn_endsOn_idx" ON "HubNotice"("startsOn", "endsOn");

