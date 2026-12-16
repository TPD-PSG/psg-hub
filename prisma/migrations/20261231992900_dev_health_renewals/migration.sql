
-- CreateTable
CREATE TABLE "DevHealthDay" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "appId" INTEGER NOT NULL,
    "day" TEXT NOT NULL,
    "checks" INTEGER NOT NULL DEFAULT 0,
    "fails" INTEGER NOT NULL DEFAULT 0,
    "totalMs" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "DevHealthDay_appId_fkey" FOREIGN KEY ("appId") REFERENCES "DevApp" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DevIncident" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "appId" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "startedAt" DATETIME NOT NULL,
    "endedAt" DATETIME,
    "cause" TEXT,
    "fix" TEXT,
    "auto" BOOLEAN NOT NULL DEFAULT false,
    "public" BOOLEAN NOT NULL DEFAULT true,
    "addedBy" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DevIncident_appId_fkey" FOREIGN KEY ("appId") REFERENCES "DevApp" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DevDeploy" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "appId" INTEGER NOT NULL,
    "env" TEXT NOT NULL DEFAULT 'live',
    "version" TEXT NOT NULL,
    "deployedOn" TEXT NOT NULL,
    "note" TEXT,
    "addedBy" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DevDeploy_appId_fkey" FOREIGN KEY ("appId") REFERENCES "DevApp" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DevRenewal" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "appId" INTEGER,
    "kind" TEXT NOT NULL DEFAULT 'other',
    "name" TEXT NOT NULL,
    "dueOn" TEXT NOT NULL,
    "everyMonths" INTEGER,
    "note" TEXT,
    "lastDoneOn" TEXT,
    "lastDoneBy" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DevRenewal_appId_fkey" FOREIGN KEY ("appId") REFERENCES "DevApp" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_DevApp" (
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
    "whiteboardUrl" TEXT,
    "roadmapMovedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "supportEmail" TEXT,
    "hosting" TEXT,
    "payments" TEXT,
    "revenueSage" REAL,
    "revenueSageMonth" TEXT,
    "brandId" INTEGER,
    "psgLine" BOOLEAN NOT NULL DEFAULT true,
    "taglines" TEXT NOT NULL DEFAULT '[]',
    "childrensData" BOOLEAN NOT NULL DEFAULT false,
    "checkUrl" TEXT,
    "checkOn" BOOLEAN NOT NULL DEFAULT true,
    "statusPage" BOOLEAN NOT NULL DEFAULT false,
    "rollback" TEXT,
    "healthState" TEXT NOT NULL DEFAULT 'unknown',
    "healthSince" DATETIME,
    "healthCheckedAt" DATETIME,
    "healthMs" INTEGER,
    "healthError" TEXT,
    "healthFails" INTEGER NOT NULL DEFAULT 0,
    "sslExpiresOn" TEXT,
    "sslCheckedAt" DATETIME,
    CONSTRAINT "DevApp_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "MarketingBrand" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_DevApp" ("brandId", "childrensData", "colour", "company", "createdAt", "domains", "feedKey", "group", "hosting", "iconUrl", "id", "initials", "key", "liveUrl", "money", "name", "nextMilestone", "payments", "pinned", "psgLine", "repo", "revenueSage", "revenueSageMonth", "roadmapMovedAt", "sortOrder", "stage", "stageChangedAt", "supportEmail", "tagline", "taglines", "target", "testUrl", "updatedAt", "whatItDoes", "whiteboardUrl", "whoUses") SELECT "brandId", "childrensData", "colour", "company", "createdAt", "domains", "feedKey", "group", "hosting", "iconUrl", "id", "initials", "key", "liveUrl", "money", "name", "nextMilestone", "payments", "pinned", "psgLine", "repo", "revenueSage", "revenueSageMonth", "roadmapMovedAt", "sortOrder", "stage", "stageChangedAt", "supportEmail", "tagline", "taglines", "target", "testUrl", "updatedAt", "whatItDoes", "whiteboardUrl", "whoUses" FROM "DevApp";
DROP TABLE "DevApp";
ALTER TABLE "new_DevApp" RENAME TO "DevApp";
CREATE UNIQUE INDEX "DevApp_key_key" ON "DevApp"("key");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "DevHealthDay_appId_day_key" ON "DevHealthDay"("appId", "day");

-- CreateIndex
CREATE INDEX "DevIncident_appId_startedAt_idx" ON "DevIncident"("appId", "startedAt");

-- CreateIndex
CREATE INDEX "DevDeploy_appId_env_deployedOn_idx" ON "DevDeploy"("appId", "env", "deployedOn");

-- CreateIndex
CREATE INDEX "DevRenewal_dueOn_idx" ON "DevRenewal"("dueOn");


-- Data: Ticketnest has a public status page (stage 9 plan)
UPDATE "DevApp" SET "statusPage" = true WHERE "key" = 'ticketnest';
-- Data: Ticketnest has no live link yet; check its holding page at ticketnest.uk so the status page has something to show
UPDATE "DevApp" SET "checkUrl" = 'https://ticketnest.uk' WHERE "key" = 'ticketnest' AND "checkUrl" IS NULL AND ("liveUrl" IS NULL OR "liveUrl" = '');
