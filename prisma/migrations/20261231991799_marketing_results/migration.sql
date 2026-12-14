-- Marketing content mix and results by post (14 Dec 2026)
-- AlterTable
ALTER TABLE "MarketingPost" ADD COLUMN "contentType" TEXT;

-- CreateTable
CREATE TABLE "MarketingPostStat" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "postId" INTEGER NOT NULL,
    "reach" INTEGER NOT NULL DEFAULT 0,
    "engagement" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "byHand" BOOLEAN NOT NULL DEFAULT false,
    "pulledAt" DATETIME,
    "lastError" TEXT,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MarketingPostStat_postId_fkey" FOREIGN KEY ("postId") REFERENCES "MarketingPost" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "MarketingPostStat_postId_key" ON "MarketingPostStat"("postId");

