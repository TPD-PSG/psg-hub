-- CreateTable
CREATE TABLE "MarketingCampaign" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "goal" TEXT,
    "startDate" TEXT NOT NULL,
    "endDate" TEXT NOT NULL,
    "brandIds" TEXT NOT NULL DEFAULT '[]',
    "channels" TEXT NOT NULL DEFAULT '[]',
    "notes" TEXT,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_MarketingPost" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "title" TEXT NOT NULL,
    "caption" TEXT,
    "platforms" TEXT NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "scheduledAt" DATETIME,
    "publishedAt" DATETIME,
    "productionId" INTEGER,
    "imageUrl" TEXT,
    "link" TEXT,
    "tags" TEXT,
    "notes" TEXT,
    "createdByUserId" INTEGER,
    "brandId" INTEGER,
    "channel" TEXT,
    "batchId" INTEGER,
    "byBot" BOOLEAN NOT NULL DEFAULT false,
    "sourceType" TEXT,
    "sourceId" INTEGER,
    "sourceLabel" TEXT,
    "sentBackNote" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "postingSince" DATETIME,
    "externalId" TEXT,
    "postedUrl" TEXT,
    "campaignId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MarketingPost_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "MarketingPost_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "MarketingPost_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "MarketingBrand" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "MarketingPost_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "MarketingBatch" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "MarketingPost_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "MarketingCampaign" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_MarketingPost" ("attempts", "batchId", "brandId", "byBot", "caption", "channel", "createdAt", "createdByUserId", "externalId", "id", "imageUrl", "lastError", "link", "notes", "platforms", "postedUrl", "postingSince", "productionId", "publishedAt", "scheduledAt", "sentBackNote", "sourceId", "sourceLabel", "sourceType", "status", "tags", "title", "updatedAt") SELECT "attempts", "batchId", "brandId", "byBot", "caption", "channel", "createdAt", "createdByUserId", "externalId", "id", "imageUrl", "lastError", "link", "notes", "platforms", "postedUrl", "postingSince", "productionId", "publishedAt", "scheduledAt", "sentBackNote", "sourceId", "sourceLabel", "sourceType", "status", "tags", "title", "updatedAt" FROM "MarketingPost";
DROP TABLE "MarketingPost";
ALTER TABLE "new_MarketingPost" RENAME TO "MarketingPost";
CREATE INDEX "MarketingPost_campaignId_idx" ON "MarketingPost"("campaignId");
CREATE INDEX "MarketingPost_brandId_scheduledAt_idx" ON "MarketingPost"("brandId", "scheduledAt");
CREATE INDEX "MarketingPost_sourceType_sourceId_idx" ON "MarketingPost"("sourceType", "sourceId");
CREATE INDEX "MarketingPost_batchId_idx" ON "MarketingPost"("batchId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "MarketingCampaign_startDate_endDate_idx" ON "MarketingCampaign"("startDate", "endDate");

