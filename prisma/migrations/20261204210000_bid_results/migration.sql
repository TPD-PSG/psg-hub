-- AlterTable
ALTER TABLE "BidQuestion" ADD COLUMN "score" REAL;
ALTER TABLE "BidQuestion" ADD COLUMN "scoreNote" TEXT;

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
    "ourScore" REAL,
    "winnerScore" REAL,
    "priceRank" INTEGER,
    "bidders" INTEGER,
    "feedback" TEXT,
    "opportunityId" INTEGER,
    CONSTRAINT "Tender_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Tender_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Tender_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Tender_bidEntityId_fkey" FOREIGN KEY ("bidEntityId") REFERENCES "Entity" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Tender_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Tender" ("awardCriteria", "bidEntityId", "buyer", "checks", "clarifyBy", "closesAt", "contractEnd", "contractStart", "cpv", "createdAt", "createdById", "decidedAt", "decidedById", "decision", "decisionReason", "framework", "id", "leadId", "notes", "noticeUrl", "outcome", "portal", "portalRef", "resultAt", "source", "stage", "summary", "title", "updatedAt", "value", "venue") SELECT "awardCriteria", "bidEntityId", "buyer", "checks", "clarifyBy", "closesAt", "contractEnd", "contractStart", "cpv", "createdAt", "createdById", "decidedAt", "decidedById", "decision", "decisionReason", "framework", "id", "leadId", "notes", "noticeUrl", "outcome", "portal", "portalRef", "resultAt", "source", "stage", "summary", "title", "updatedAt", "value", "venue" FROM "Tender";
DROP TABLE "Tender";
ALTER TABLE "new_Tender" RENAME TO "Tender";
CREATE UNIQUE INDEX "Tender_opportunityId_key" ON "Tender"("opportunityId");
CREATE INDEX "Tender_stage_idx" ON "Tender"("stage");
CREATE INDEX "Tender_closesAt_idx" ON "Tender"("closesAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

