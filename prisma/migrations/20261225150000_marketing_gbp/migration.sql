-- AlterTable
ALTER TABLE "MarketingBrand" ADD COLUMN "gbpLastError" TEXT;
ALTER TABLE "MarketingBrand" ADD COLUMN "gbpLastRunAt" DATETIME;
ALTER TABLE "MarketingBrand" ADD COLUMN "gbpLocation" TEXT;
ALTER TABLE "MarketingBrand" ADD COLUMN "gbpReviewUrl" TEXT;
ALTER TABLE "MarketingBrand" ADD COLUMN "gbpTitle" TEXT;

-- CreateTable
CREATE TABLE "MarketingReview" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "brandId" INTEGER NOT NULL,
    "reviewId" TEXT NOT NULL,
    "reviewer" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,
    "reviewedAt" DATETIME NOT NULL,
    "theirReply" TEXT,
    "replyDraft" TEXT,
    "draftedBy" TEXT,
    "draftedById" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'new',
    "approvedById" INTEGER,
    "approvedAt" DATETIME,
    "repliedAt" DATETIME,
    "lastError" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MarketingReview_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "MarketingBrand" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MarketingReview_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_MarketingGoogle" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT DEFAULT 1,
    "tokenEnc" TEXT,
    "refreshEnc" TEXT,
    "tokenExpiresAt" DATETIME,
    "connectedAt" DATETIME,
    "connectedById" INTEGER,
    "sites" TEXT,
    "adsAllowed" BOOLEAN NOT NULL DEFAULT false,
    "gbpAllowed" BOOLEAN NOT NULL DEFAULT false,
    "gbpLocations" TEXT,
    "lastRunAt" DATETIME,
    "lastError" TEXT
);
INSERT INTO "new_MarketingGoogle" ("adsAllowed", "connectedAt", "connectedById", "id", "lastError", "lastRunAt", "refreshEnc", "sites", "tokenEnc", "tokenExpiresAt") SELECT "adsAllowed", "connectedAt", "connectedById", "id", "lastError", "lastRunAt", "refreshEnc", "sites", "tokenEnc", "tokenExpiresAt" FROM "MarketingGoogle";
DROP TABLE "MarketingGoogle";
ALTER TABLE "new_MarketingGoogle" RENAME TO "MarketingGoogle";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "MarketingReview_status_idx" ON "MarketingReview"("status");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingReview_brandId_reviewId_key" ON "MarketingReview"("brandId", "reviewId");

