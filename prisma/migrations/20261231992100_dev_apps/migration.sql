-- Apps development stage 1 (15 Dec 2026): the apps (DevApp) and their change history (DevAppLog). New tables only.
-- CreateTable
CREATE TABLE "DevApp" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "group" TEXT NOT NULL,
    "stage" TEXT NOT NULL DEFAULT 'ideas',
    "tagline" TEXT,
    "whatItDoes" TEXT,
    "whoUses" TEXT,
    "money" TEXT,
    "company" TEXT,
    "domains" TEXT NOT NULL DEFAULT '[]',
    "repo" TEXT,
    "testUrl" TEXT,
    "liveUrl" TEXT,
    "iconUrl" TEXT,
    "initials" TEXT,
    "colour" TEXT,
    "nextMilestone" TEXT,
    "target" TEXT,
    "feedKey" TEXT,
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "stageChangedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "DevAppLog" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "appId" INTEGER,
    "userId" INTEGER,
    "userName" TEXT,
    "source" TEXT NOT NULL DEFAULT 'hub',
    "action" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DevAppLog_appId_fkey" FOREIGN KEY ("appId") REFERENCES "DevApp" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "DevApp_key_key" ON "DevApp"("key");

-- CreateIndex
CREATE INDEX "DevAppLog_appId_createdAt_idx" ON "DevAppLog"("appId", "createdAt");

