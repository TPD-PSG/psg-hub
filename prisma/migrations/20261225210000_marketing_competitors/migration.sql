-- CreateTable
CREATE TABLE "MarketingCompetitor" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "website" TEXT,
    "pages" TEXT NOT NULL DEFAULT '[]',
    "newsTerms" TEXT NOT NULL,
    "notes" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastCheckedAt" DATETIME,
    "lastError" TEXT,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "MarketingCompetitorPage" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "competitorId" INTEGER NOT NULL,
    "url" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "checkedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MarketingCompetitorPage_competitorId_fkey" FOREIGN KEY ("competitorId") REFERENCES "MarketingCompetitor" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MarketingCompetitorNews" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "competitorId" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "link" TEXT NOT NULL,
    "source" TEXT,
    "publishedAt" DATETIME,
    "seenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MarketingCompetitorNews_competitorId_fkey" FOREIGN KEY ("competitorId") REFERENCES "MarketingCompetitor" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MarketingCompetitorWeek" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "weekStart" TEXT NOT NULL,
    "summary" TEXT,
    "facts" TEXT NOT NULL DEFAULT '[]',
    "error" TEXT,
    "builtAt" DATETIME
);

-- CreateIndex
CREATE UNIQUE INDEX "MarketingCompetitorPage_competitorId_url_key" ON "MarketingCompetitorPage"("competitorId", "url");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingCompetitorNews_competitorId_link_key" ON "MarketingCompetitorNews"("competitorId", "link");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingCompetitorWeek_weekStart_key" ON "MarketingCompetitorWeek"("weekStart");

