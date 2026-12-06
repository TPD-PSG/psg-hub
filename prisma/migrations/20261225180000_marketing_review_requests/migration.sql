-- AlterTable
ALTER TABLE "MarketingBrand" ADD COLUMN "reviewLink" TEXT;

-- CreateTable
CREATE TABLE "MarketingReviewRequest" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "brandId" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "sourceId" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "contactName" TEXT,
    "email" TEXT,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "reason" TEXT,
    "sentAt" DATETIME,
    "sentById" INTEGER,
    "lastError" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MarketingReviewRequest_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "MarketingBrand" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MarketingReviewRequest_sentById_fkey" FOREIGN KEY ("sentById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "MarketingReviewRequest_email_idx" ON "MarketingReviewRequest"("email");

-- CreateIndex
CREATE INDEX "MarketingReviewRequest_status_idx" ON "MarketingReviewRequest"("status");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingReviewRequest_source_sourceId_key" ON "MarketingReviewRequest"("source", "sourceId");

