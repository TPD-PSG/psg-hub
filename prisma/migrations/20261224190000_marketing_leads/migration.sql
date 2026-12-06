-- CreateTable
CREATE TABLE "MarketingLead" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "brandId" INTEGER,
    "source" TEXT NOT NULL,
    "channel" TEXT,
    "campaignId" INTEGER,
    "page" TEXT,
    "name" TEXT NOT NULL,
    "organisation" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "message" TEXT,
    "status" TEXT NOT NULL DEFAULT 'new',
    "opportunityId" INTEGER,
    "emailMessageId" TEXT,
    "createdById" INTEGER,
    "decidedById" INTEGER,
    "decidedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MarketingLead_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "MarketingBrand" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "MarketingLead_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "MarketingCampaign" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "MarketingLead_emailMessageId_key" ON "MarketingLead"("emailMessageId");

-- CreateIndex
CREATE INDEX "MarketingLead_status_createdAt_idx" ON "MarketingLead"("status", "createdAt");

-- CreateIndex
CREATE INDEX "MarketingLead_brandId_idx" ON "MarketingLead"("brandId");

