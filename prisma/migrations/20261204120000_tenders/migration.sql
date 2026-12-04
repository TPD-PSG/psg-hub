-- CreateTable
CREATE TABLE "Tender" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "title" TEXT NOT NULL,
    "buyer" TEXT,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "noticeUrl" TEXT,
    "portal" TEXT,
    "portalRef" TEXT,
    "value" REAL,
    "framework" BOOLEAN NOT NULL DEFAULT false,
    "closesAt" DATETIME,
    "clarifyBy" DATETIME,
    "contractStart" DATETIME,
    "contractEnd" DATETIME,
    "cpv" TEXT,
    "venue" TEXT,
    "summary" TEXT,
    "awardCriteria" TEXT,
    "stage" TEXT NOT NULL DEFAULT 'watching',
    "leadId" INTEGER,
    "checks" TEXT,
    "decision" TEXT,
    "decisionReason" TEXT,
    "decidedById" INTEGER,
    "decidedAt" DATETIME,
    "outcome" TEXT,
    "resultAt" DATETIME,
    "notes" TEXT,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Tender_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Tender_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Tender_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TenderMember" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "tenderId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    CONSTRAINT "TenderMember_tenderId_fkey" FOREIGN KEY ("tenderId") REFERENCES "Tender" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TenderMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TenderTime" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "tenderId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "date" DATETIME NOT NULL,
    "hours" REAL NOT NULL,
    "dayRate" REAL,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TenderTime_tenderId_fkey" FOREIGN KEY ("tenderId") REFERENCES "Tender" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TenderTime_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "Tender_stage_idx" ON "Tender"("stage");

-- CreateIndex
CREATE INDEX "Tender_closesAt_idx" ON "Tender"("closesAt");

-- CreateIndex
CREATE UNIQUE INDEX "TenderMember_tenderId_userId_key" ON "TenderMember"("tenderId", "userId");

-- CreateIndex
CREATE INDEX "TenderTime_tenderId_idx" ON "TenderTime"("tenderId");

