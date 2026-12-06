-- CreateTable
CREATE TABLE "MarketingMediaContact" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "outlet" TEXT,
    "beat" TEXT,
    "phone" TEXT,
    "brandIds" TEXT NOT NULL DEFAULT '[]',
    "why" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "unsubscribedAt" DATETIME,
    "addedById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "MarketingPressRelease" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "brandId" INTEGER NOT NULL,
    "headline" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "embargoUntil" DATETIME,
    "contactLine" TEXT,
    "mediaIds" TEXT NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "approvedById" INTEGER,
    "approvedAt" DATETIME,
    "sentAt" DATETIME,
    "recipients" INTEGER NOT NULL DEFAULT 0,
    "sentCount" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MarketingPressRelease_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "MarketingBrand" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MarketingPressRelease_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MarketingPressSend" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "releaseId" INTEGER NOT NULL,
    "mediaId" INTEGER NOT NULL,
    "sentAt" DATETIME,
    "error" TEXT,
    CONSTRAINT "MarketingPressSend_releaseId_fkey" FOREIGN KEY ("releaseId") REFERENCES "MarketingPressRelease" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MarketingPressSend_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "MarketingMediaContact" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "MarketingMediaContact_email_key" ON "MarketingMediaContact"("email");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingMediaContact_token_key" ON "MarketingMediaContact"("token");

-- CreateIndex
CREATE INDEX "MarketingPressRelease_status_idx" ON "MarketingPressRelease"("status");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingPressSend_releaseId_mediaId_key" ON "MarketingPressSend"("releaseId", "mediaId");

