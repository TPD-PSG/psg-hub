-- CreateTable
CREATE TABLE "MarketingBatch" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "weekStart" TEXT NOT NULL,
    "createdById" INTEGER,
    "buildingSince" DATETIME,
    "builtAt" DATETIME,
    "error" TEXT,
    "emailedAt" DATETIME,
    "approvedAt" DATETIME,
    "approvedById" INTEGER,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MarketingBatch_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "MarketingBatch_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MarketingBrief" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "text" TEXT NOT NULL,
    "brandId" INTEGER,
    "productionId" INTEGER,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usedAt" DATETIME,
    "batchId" INTEGER,
    CONSTRAINT "MarketingBrief_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "MarketingBrand" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "MarketingBrief_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "MarketingBrief_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "MarketingBrief_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "MarketingBatch" ("id") ON DELETE SET NULL ON UPDATE CASCADE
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
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MarketingPost_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "MarketingPost_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "MarketingPost_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "MarketingBrand" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "MarketingPost_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "MarketingBatch" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_MarketingPost" ("brandId", "caption", "channel", "createdAt", "createdByUserId", "id", "imageUrl", "link", "notes", "platforms", "productionId", "publishedAt", "scheduledAt", "status", "tags", "title", "updatedAt") SELECT "brandId", "caption", "channel", "createdAt", "createdByUserId", "id", "imageUrl", "link", "notes", "platforms", "productionId", "publishedAt", "scheduledAt", "status", "tags", "title", "updatedAt" FROM "MarketingPost";
DROP TABLE "MarketingPost";
ALTER TABLE "new_MarketingPost" RENAME TO "MarketingPost";
CREATE INDEX "MarketingPost_brandId_scheduledAt_idx" ON "MarketingPost"("brandId", "scheduledAt");
CREATE INDEX "MarketingPost_sourceType_sourceId_idx" ON "MarketingPost"("sourceType", "sourceId");
CREATE INDEX "MarketingPost_batchId_idx" ON "MarketingPost"("batchId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "MarketingBatch_weekStart_key" ON "MarketingBatch"("weekStart");

