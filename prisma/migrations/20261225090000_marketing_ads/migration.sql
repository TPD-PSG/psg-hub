
-- CreateTable
CREATE TABLE "MarketingAd" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "brandId" INTEGER NOT NULL,
    "campaignId" INTEGER,
    "name" TEXT NOT NULL,
    "headlines" TEXT NOT NULL,
    "descriptions" TEXT NOT NULL,
    "finalUrl" TEXT NOT NULL,
    "keywords" TEXT NOT NULL,
    "matchType" TEXT NOT NULL DEFAULT 'PHRASE',
    "dailyBudget" REAL NOT NULL,
    "maxCpc" REAL NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "googleCampaign" TEXT,
    "googleAdGroupAd" TEXT,
    "pausedReason" TEXT,
    "pausedAt" DATETIME,
    "lastError" TEXT,
    "createdById" INTEGER,
    "approvedById" INTEGER,
    "approvedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MarketingAd_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "MarketingBrand" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MarketingAd_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "MarketingCampaign" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MarketingAdDay" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "adId" INTEGER NOT NULL,
    "day" TEXT NOT NULL,
    "cost" REAL NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "conversions" REAL NOT NULL DEFAULT 0,
    CONSTRAINT "MarketingAdDay_adId_fkey" FOREIGN KEY ("adId") REFERENCES "MarketingAd" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MarketingAdSpend" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "brandId" INTEGER NOT NULL,
    "day" TEXT NOT NULL,
    "cost" REAL NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "MarketingAdSpend_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "MarketingBrand" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MarketingCapPause" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "brandId" INTEGER NOT NULL,
    "month" TEXT NOT NULL,
    "campaign" TEXT NOT NULL,
    "pausedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resumedAt" DATETIME,
    CONSTRAINT "MarketingCapPause_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "MarketingBrand" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MarketingSale" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "brandId" INTEGER NOT NULL,
    "orderId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "total" REAL NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'GBP',
    "source" TEXT,
    "medium" TEXT,
    "campaign" TEXT,
    "adId" INTEGER,
    "postId" INTEGER,
    "campaignId" INTEGER,
    CONSTRAINT "MarketingSale_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "MarketingBrand" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_MarketingBrand" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "color" TEXT,
    "voice" TEXT,
    "guidance" TEXT,
    "entityId" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "searchSite" TEXT,
    "website" TEXT,
    "adsCustomerId" TEXT,
    "adsSupplierId" INTEGER,
    "adsBilling" TEXT NOT NULL DEFAULT 'monthly',
    "adsLastRunAt" DATETIME,
    "adsLastError" TEXT,
    "shopDomain" TEXT,
    "shopLastRunAt" DATETIME,
    "shopLastError" TEXT,
    "accountsFromId" INTEGER,
    CONSTRAINT "MarketingBrand_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "MarketingBrand_accountsFromId_fkey" FOREIGN KEY ("accountsFromId") REFERENCES "MarketingBrand" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_MarketingBrand" ("accountsFromId", "active", "color", "createdAt", "entityId", "guidance", "id", "name", "searchSite", "sortOrder", "updatedAt", "voice", "website") SELECT "accountsFromId", "active", "color", "createdAt", "entityId", "guidance", "id", "name", "searchSite", "sortOrder", "updatedAt", "voice", "website" FROM "MarketingBrand";
DROP TABLE "MarketingBrand";
ALTER TABLE "new_MarketingBrand" RENAME TO "MarketingBrand";
CREATE TABLE "new_MarketingGoogle" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT DEFAULT 1,
    "tokenEnc" TEXT,
    "refreshEnc" TEXT,
    "tokenExpiresAt" DATETIME,
    "connectedAt" DATETIME,
    "connectedById" INTEGER,
    "sites" TEXT,
    "adsAllowed" BOOLEAN NOT NULL DEFAULT false,
    "lastRunAt" DATETIME,
    "lastError" TEXT
);
INSERT INTO "new_MarketingGoogle" ("connectedAt", "connectedById", "id", "lastError", "lastRunAt", "refreshEnc", "sites", "tokenEnc", "tokenExpiresAt") SELECT "connectedAt", "connectedById", "id", "lastError", "lastRunAt", "refreshEnc", "sites", "tokenEnc", "tokenExpiresAt" FROM "MarketingGoogle";
DROP TABLE "MarketingGoogle";
ALTER TABLE "new_MarketingGoogle" RENAME TO "MarketingGoogle";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "MarketingAd_brandId_status_idx" ON "MarketingAd"("brandId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingAdDay_adId_day_key" ON "MarketingAdDay"("adId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingAdSpend_brandId_day_key" ON "MarketingAdSpend"("brandId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingCapPause_brandId_month_campaign_key" ON "MarketingCapPause"("brandId", "month", "campaign");

-- CreateIndex
CREATE INDEX "MarketingSale_brandId_day_idx" ON "MarketingSale"("brandId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingSale_brandId_orderId_key" ON "MarketingSale"("brandId", "orderId");

