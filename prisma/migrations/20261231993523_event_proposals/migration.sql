-- Events stage 2.7: proposals built from an enquiry, in sections
CREATE TABLE "EventProposal" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "enquiryId" INTEGER,
    "quoteId" INTEGER,
    "title" TEXT NOT NULL,
    "clientName" TEXT NOT NULL,
    "venue" TEXT,
    "eventDate" DATETIME,
    "guests" INTEGER,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "sections" TEXT NOT NULL DEFAULT '[]',
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE INDEX "EventProposal_enquiryId_idx" ON "EventProposal"("enquiryId");
