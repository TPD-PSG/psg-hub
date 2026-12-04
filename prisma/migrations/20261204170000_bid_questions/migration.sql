-- CreateTable
CREATE TABLE "BuyerDocument" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "tenderId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL DEFAULT 0,
    "fileKey" TEXT,
    "data" TEXT NOT NULL DEFAULT '',
    "kind" TEXT NOT NULL DEFAULT 'itt',
    "version" TEXT,
    "receivedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" DATETIME,
    "uploadedById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BuyerDocument_tenderId_fkey" FOREIGN KEY ("tenderId") REFERENCES "Tender" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BuyerDocument_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "BidQuestion" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "tenderId" INTEGER NOT NULL,
    "number" TEXT NOT NULL,
    "wording" TEXT NOT NULL,
    "weighting" REAL,
    "wordLimit" INTEGER,
    "charLimit" INTEGER,
    "guidance" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "ownerId" INTEGER,
    "dueAt" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'not_started',
    "answer" TEXT NOT NULL DEFAULT '',
    "libraryUsed" TEXT,
    "casesUsed" TEXT,
    "check" TEXT,
    "reviewerId" INTEGER,
    "reviewNote" TEXT,
    "approvedById" INTEGER,
    "approvedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "BidQuestion_tenderId_fkey" FOREIGN KEY ("tenderId") REFERENCES "Tender" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BidQuestion_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "BidQuestion_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "BidQuestion_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "BidAnswerVersion" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "questionId" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "note" TEXT,
    "savedById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BidAnswerVersion_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "BidQuestion" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BidAnswerVersion_savedById_fkey" FOREIGN KEY ("savedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "BuyerDocument_tenderId_idx" ON "BuyerDocument"("tenderId");

-- CreateIndex
CREATE INDEX "BidQuestion_tenderId_sortOrder_idx" ON "BidQuestion"("tenderId", "sortOrder");

-- CreateIndex
CREATE INDEX "BidAnswerVersion_questionId_createdAt_idx" ON "BidAnswerVersion"("questionId", "createdAt");

