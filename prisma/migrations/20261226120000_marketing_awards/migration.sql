-- CreateTable
CREATE TABLE "MarketingAward" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "brandId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT,
    "organiser" TEXT,
    "url" TEXT,
    "deadline" DATETIME,
    "questions" TEXT,
    "facts" TEXT,
    "caseStudyIds" TEXT NOT NULL DEFAULT '[]',
    "entry" TEXT,
    "gaps" TEXT,
    "status" TEXT NOT NULL DEFAULT 'idea',
    "remindersSent" TEXT NOT NULL DEFAULT '[]',
    "approvedById" INTEGER,
    "approvedAt" DATETIME,
    "enteredAt" DATETIME,
    "notes" TEXT,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MarketingAward_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "MarketingBrand" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MarketingAward_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "MarketingAward_deadline_idx" ON "MarketingAward"("deadline");

