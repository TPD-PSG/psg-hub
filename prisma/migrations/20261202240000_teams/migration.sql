-- AlterTable
ALTER TABLE "User" ADD COLUMN "teamsConversationId" TEXT;
ALTER TABLE "User" ADD COLUMN "teamsLinkedAt" DATETIME;
ALTER TABLE "User" ADD COLUMN "teamsServiceUrl" TEXT;

-- CreateTable
CREATE TABLE "TeamsChannel" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "webhookUrl" TEXT NOT NULL,
    "kinds" TEXT NOT NULL DEFAULT '[]',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastPostedAt" DATETIME,
    "lastError" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "TeamsLog" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER,
    "channelId" INTEGER,
    "kind" TEXT NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "error" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TeamsLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- AlterTable
ALTER TABLE "NotificationPref" ADD COLUMN "teams" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "TeamsLog_createdAt_idx" ON "TeamsLog"("createdAt");

