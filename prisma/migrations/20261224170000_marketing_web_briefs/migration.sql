-- AlterTable
ALTER TABLE "MarketingBrand" ADD COLUMN "website" TEXT;

-- CreateTable
CREATE TABLE "MarketingWebBrief" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "brandId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "details" TEXT NOT NULL,
    "page" TEXT,
    "sourceType" TEXT,
    "sourceId" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'ready',
    "copiedAt" DATETIME,
    "copiedById" INTEGER,
    "liveUrl" TEXT,
    "doneAt" DATETIME,
    "doneById" INTEGER,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MarketingWebBrief_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "MarketingBrand" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "MarketingWebBrief_brandId_status_idx" ON "MarketingWebBrief"("brandId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingWebBrief_sourceType_sourceId_key" ON "MarketingWebBrief"("sourceType", "sourceId");

