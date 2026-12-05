-- What's new: release notes, the weekly email log, and when each person last looked
ALTER TABLE "User" ADD COLUMN "whatsNewSeenAt" DATETIME;

CREATE TABLE "ReleaseNote" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "key" TEXT,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "link" TEXT,
    "access" TEXT NOT NULL DEFAULT 'everyone',
    "screenshot" TEXT,
    "highlight" BOOLEAN NOT NULL DEFAULT false,
    "published" BOOLEAN NOT NULL DEFAULT true,
    "shippedAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE UNIQUE INDEX "ReleaseNote_key_key" ON "ReleaseNote"("key");
CREATE INDEX "ReleaseNote_shippedAt_idx" ON "ReleaseNote"("shippedAt");

CREATE TABLE "WhatsNewSend" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER NOT NULL,
    "week" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "sentAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WhatsNewSend_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "WhatsNewSend_userId_week_key" ON "WhatsNewSend"("userId", "week");
