-- PSG mailing list stage 6: the monthly Apps newsletter
CREATE TABLE "MarketingAppsIssue" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "month" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "intro" TEXT NOT NULL,
    "parts" TEXT NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "approvedById" INTEGER,
    "approvedAt" DATETIME,
    "sentAt" DATETIME,
    "recipients" INTEGER NOT NULL DEFAULT 0,
    "sentCount" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE UNIQUE INDEX "MarketingAppsIssue_month_key" ON "MarketingAppsIssue"("month");
CREATE INDEX "MarketingAppsIssue_status_idx" ON "MarketingAppsIssue"("status");

CREATE TABLE "MarketingAppsIssueSend" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "issueId" INTEGER NOT NULL,
    "contactId" INTEGER NOT NULL,
    "sentAt" DATETIME,
    "error" TEXT,
    CONSTRAINT "MarketingAppsIssueSend_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "MarketingAppsIssue" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MarketingAppsIssueSend_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "MarketingContact" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "MarketingAppsIssueSend_issueId_contactId_key" ON "MarketingAppsIssueSend"("issueId", "contactId");
