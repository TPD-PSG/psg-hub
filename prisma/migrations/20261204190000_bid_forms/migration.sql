-- AlterTable
ALTER TABLE "CompanyProfile" ADD COLUMN "cdpId" TEXT;

-- CreateTable
CREATE TABLE "BidForm" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "tenderId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'sq',
    "documentId" INTEGER,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "BidForm_tenderId_fkey" FOREIGN KEY ("tenderId") REFERENCES "Tender" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BidForm_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "BuyerDocument" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "BidFormField" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "formId" INTEGER NOT NULL,
    "part" TEXT,
    "label" TEXT NOT NULL,
    "hint" TEXT,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "value" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'needs',
    "complianceItemId" INTEGER,
    "anchor" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "updatedById" INTEGER,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "BidFormField_formId_fkey" FOREIGN KEY ("formId") REFERENCES "BidForm" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BidFormField_complianceItemId_fkey" FOREIGN KEY ("complianceItemId") REFERENCES "ComplianceItem" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "BidFormField_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Tender" (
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
    "bidEntityId" INTEGER,
    CONSTRAINT "Tender_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Tender_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Tender_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Tender_bidEntityId_fkey" FOREIGN KEY ("bidEntityId") REFERENCES "Entity" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Tender" ("awardCriteria", "buyer", "checks", "clarifyBy", "closesAt", "contractEnd", "contractStart", "cpv", "createdAt", "createdById", "decidedAt", "decidedById", "decision", "decisionReason", "framework", "id", "leadId", "notes", "noticeUrl", "outcome", "portal", "portalRef", "resultAt", "source", "stage", "summary", "title", "updatedAt", "value", "venue") SELECT "awardCriteria", "buyer", "checks", "clarifyBy", "closesAt", "contractEnd", "contractStart", "cpv", "createdAt", "createdById", "decidedAt", "decidedById", "decision", "decisionReason", "framework", "id", "leadId", "notes", "noticeUrl", "outcome", "portal", "portalRef", "resultAt", "source", "stage", "summary", "title", "updatedAt", "value", "venue" FROM "Tender";
DROP TABLE "Tender";
ALTER TABLE "new_Tender" RENAME TO "Tender";
CREATE INDEX "Tender_stage_idx" ON "Tender"("stage");
CREATE INDEX "Tender_closesAt_idx" ON "Tender"("closesAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "BidForm_tenderId_idx" ON "BidForm"("tenderId");

-- CreateIndex
CREATE INDEX "BidFormField_formId_idx" ON "BidFormField"("formId");

