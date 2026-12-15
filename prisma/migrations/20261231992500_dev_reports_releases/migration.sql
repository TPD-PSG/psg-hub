-- Apps development stage 5 (15 Dec 2026): bugs, feedback and support messages, releases, each app's support address.
-- AlterTable
ALTER TABLE "DevApp" ADD COLUMN "supportEmail" TEXT;

-- CreateTable
CREATE TABLE "DevReport" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "appId" INTEGER,
    "kind" TEXT NOT NULL DEFAULT 'bug',
    "status" TEXT NOT NULL DEFAULT 'new',
    "urgent" BOOLEAN NOT NULL DEFAULT false,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "fromName" TEXT,
    "fromEmail" TEXT,
    "source" TEXT NOT NULL DEFAULT 'hub',
    "emailMessageId" TEXT,
    "pageUrl" TEXT,
    "roadmapItemId" INTEGER,
    "releaseId" INTEGER,
    "note" TEXT,
    "createdBy" INTEGER,
    "resolvedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DevReport_appId_fkey" FOREIGN KEY ("appId") REFERENCES "DevApp" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DevReport_roadmapItemId_fkey" FOREIGN KEY ("roadmapItemId") REFERENCES "DevRoadmapItem" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "DevReport_releaseId_fkey" FOREIGN KEY ("releaseId") REFERENCES "DevRelease" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DevRelease" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "appId" INTEGER NOT NULL,
    "version" TEXT NOT NULL,
    "releasedOn" TEXT NOT NULL,
    "notes" TEXT NOT NULL,
    "releaseNoteId" INTEGER,
    "createdBy" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DevRelease_appId_fkey" FOREIGN KEY ("appId") REFERENCES "DevApp" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "DevReport_emailMessageId_key" ON "DevReport"("emailMessageId");

-- CreateIndex
CREATE INDEX "DevReport_appId_status_createdAt_idx" ON "DevReport"("appId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "DevReport_status_urgent_idx" ON "DevReport"("status", "urgent");

-- CreateIndex
CREATE INDEX "DevRelease_appId_releasedOn_idx" ON "DevRelease"("appId", "releasedOn");


-- Data: Ticketnest's support address (from the build plan)
UPDATE "DevApp" SET "supportEmail" = 'support@ticketnest.uk' WHERE "key" = 'ticketnest' AND "supportEmail" IS NULL;
