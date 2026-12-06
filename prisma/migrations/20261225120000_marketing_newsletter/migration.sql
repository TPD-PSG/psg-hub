
-- CreateTable
CREATE TABLE "MarketingContact" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "organisation" TEXT,
    "brandIds" TEXT NOT NULL DEFAULT '[]',
    "consentSource" TEXT NOT NULL,
    "consentNote" TEXT,
    "consentAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmedAt" DATETIME,
    "unsubscribedAt" DATETIME,
    "token" TEXT NOT NULL,
    "clientContactId" INTEGER,
    "addedById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "MarketingNewsletter" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "brandId" INTEGER NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "createdById" INTEGER,
    "approvedById" INTEGER,
    "approvedAt" DATETIME,
    "sentAt" DATETIME,
    "recipients" INTEGER NOT NULL DEFAULT 0,
    "sentCount" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MarketingNewsletter_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "MarketingBrand" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MarketingNewsletterSend" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "newsletterId" INTEGER NOT NULL,
    "contactId" INTEGER NOT NULL,
    "sentAt" DATETIME,
    "error" TEXT,
    CONSTRAINT "MarketingNewsletterSend_newsletterId_fkey" FOREIGN KEY ("newsletterId") REFERENCES "MarketingNewsletter" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MarketingNewsletterSend_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "MarketingContact" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "MarketingContact_email_key" ON "MarketingContact"("email");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingContact_token_key" ON "MarketingContact"("token");

-- CreateIndex
CREATE INDEX "MarketingContact_unsubscribedAt_idx" ON "MarketingContact"("unsubscribedAt");

-- CreateIndex
CREATE INDEX "MarketingNewsletter_status_idx" ON "MarketingNewsletter"("status");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingNewsletterSend_newsletterId_contactId_key" ON "MarketingNewsletterSend"("newsletterId", "contactId");

