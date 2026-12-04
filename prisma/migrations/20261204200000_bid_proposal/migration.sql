-- CreateTable
CREATE TABLE "ProposalSection" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "tenderId" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "kind" TEXT NOT NULL DEFAULT 'text',
    "title" TEXT NOT NULL,
    "subtitle" TEXT,
    "text" TEXT NOT NULL DEFAULT '',
    "questionId" INTEGER,
    "libraryAnswerId" INTEGER,
    "caseIds" TEXT,
    "cvIds" TEXT,
    "imageName" TEXT,
    "imageMime" TEXT,
    "imageKey" TEXT,
    "imageData" TEXT NOT NULL DEFAULT '',
    "updatedAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProposalSection_tenderId_fkey" FOREIGN KEY ("tenderId") REFERENCES "Tender" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ProposalSection_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "BidQuestion" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ProposalSection_libraryAnswerId_fkey" FOREIGN KEY ("libraryAnswerId") REFERENCES "LibraryAnswer" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ProposalVersion" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "tenderId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "size" INTEGER NOT NULL DEFAULT 0,
    "fileKey" TEXT,
    "data" TEXT NOT NULL DEFAULT '',
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProposalVersion_tenderId_fkey" FOREIGN KEY ("tenderId") REFERENCES "Tender" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ProposalVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "ProposalSection_tenderId_sortOrder_idx" ON "ProposalSection"("tenderId", "sortOrder");

-- CreateIndex
CREATE INDEX "ProposalVersion_tenderId_createdAt_idx" ON "ProposalVersion"("tenderId", "createdAt");

