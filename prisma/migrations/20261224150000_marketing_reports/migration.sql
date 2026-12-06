-- CreateTable
CREATE TABLE "MarketingMetric" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "brandId" INTEGER NOT NULL,
    "channel" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "reach" INTEGER NOT NULL DEFAULT 0,
    "engagement" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "followers" INTEGER,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MarketingMetric_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "MarketingBrand" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MarketingReport" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "kind" TEXT NOT NULL,
    "periodStart" TEXT NOT NULL,
    "periodEnd" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" DATETIME,
    "sentTo" TEXT
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_MarketingSettings" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT DEFAULT 1,
    "creditDesigner" BOOLEAN NOT NULL DEFAULT true,
    "pauseMissedAds" BOOLEAN NOT NULL DEFAULT true,
    "stopAtCap" BOOLEAN NOT NULL DEFAULT true,
    "emailBatch" BOOLEAN NOT NULL DEFAULT true,
    "reportUserIds" TEXT NOT NULL DEFAULT '[]',
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_MarketingSettings" ("creditDesigner", "emailBatch", "id", "pauseMissedAds", "stopAtCap", "updatedAt") SELECT "creditDesigner", "emailBatch", "id", "pauseMissedAds", "stopAtCap", "updatedAt" FROM "MarketingSettings";
DROP TABLE "MarketingSettings";
ALTER TABLE "new_MarketingSettings" RENAME TO "MarketingSettings";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "MarketingMetric_day_idx" ON "MarketingMetric"("day");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingMetric_brandId_channel_day_key" ON "MarketingMetric"("brandId", "channel", "day");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingReport_kind_periodStart_key" ON "MarketingReport"("kind", "periodStart");


-- Reports go to Toby to start with (6 Dec 2026); admins can change who gets them on the Reports tab
INSERT OR IGNORE INTO "MarketingSettings" ("id", "updatedAt") VALUES (1, CURRENT_TIMESTAMP);
UPDATE "MarketingSettings" SET "reportUserIds" = COALESCE((SELECT json_array("id") FROM "User" WHERE lower("email") = 'toby@production-solutions.group' LIMIT 1), '[]') WHERE "id" = 1;
