-- AlterTable
ALTER TABLE "MarketingBrand" ADD COLUMN "searchSite" TEXT;

-- CreateTable
CREATE TABLE "MarketingGoogle" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT DEFAULT 1,
    "tokenEnc" TEXT,
    "refreshEnc" TEXT,
    "tokenExpiresAt" DATETIME,
    "connectedAt" DATETIME,
    "connectedById" INTEGER,
    "sites" TEXT,
    "lastRunAt" DATETIME,
    "lastError" TEXT
);

-- CreateTable
CREATE TABLE "MarketingKeyword" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "brandId" INTEGER NOT NULL,
    "term" TEXT NOT NULL,
    "targetPage" TEXT,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MarketingKeyword_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "MarketingBrand" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MarketingKeywordWeek" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "keywordId" INTEGER NOT NULL,
    "week" TEXT NOT NULL,
    "position" REAL,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "page" TEXT,
    CONSTRAINT "MarketingKeywordWeek_keywordId_fkey" FOREIGN KEY ("keywordId") REFERENCES "MarketingKeyword" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MarketingSeoTask" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "brandId" INTEGER NOT NULL,
    "key" TEXT,
    "page" TEXT,
    "keyword" TEXT,
    "issue" TEXT NOT NULL,
    "fix" TEXT,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "status" TEXT NOT NULL DEFAULT 'open',
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "doneAt" DATETIME,
    "doneById" INTEGER,
    CONSTRAINT "MarketingSeoTask_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "MarketingBrand" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "MarketingKeyword_brandId_term_key" ON "MarketingKeyword"("brandId", "term");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingKeywordWeek_keywordId_week_key" ON "MarketingKeywordWeek"("keywordId", "week");

-- CreateIndex
CREATE INDEX "MarketingSeoTask_brandId_status_idx" ON "MarketingSeoTask"("brandId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingSeoTask_brandId_key_key" ON "MarketingSeoTask"("brandId", "key");

