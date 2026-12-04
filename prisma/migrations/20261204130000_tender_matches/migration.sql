-- CreateTable
CREATE TABLE "TenderMatch" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "source" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "buyer" TEXT,
    "description" TEXT,
    "value" REAL,
    "closesAt" DATETIME,
    "noticeUrl" TEXT,
    "cpv" TEXT,
    "matchedOn" TEXT,
    "publishedAt" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'new',
    "tenderId" INTEGER,
    "decidedById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "TenderMatch_status_idx" ON "TenderMatch"("status");

-- CreateIndex
CREATE UNIQUE INDEX "TenderMatch_source_externalId_key" ON "TenderMatch"("source", "externalId");

