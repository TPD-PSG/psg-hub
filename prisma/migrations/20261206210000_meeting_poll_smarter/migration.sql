-- Meeting polls stage 4: reminders and templates
ALTER TABLE "MeetingPoll" ADD COLUMN "autoRemind" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "MeetingPoll" ADD COLUMN "remindedAt" DATETIME;

CREATE TABLE "MeetingPollTemplate" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "ownerId" INTEGER,
    "title" TEXT NOT NULL,
    "lengthMins" INTEGER NOT NULL DEFAULT 60,
    "whereKind" TEXT NOT NULL DEFAULT 'teams',
    "whereText" TEXT,
    "note" TEXT,
    "invitees" TEXT NOT NULL DEFAULT '[]',
    "forProduction" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MeetingPollTemplate_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "MeetingPollTemplate_ownerId_idx" ON "MeetingPollTemplate"("ownerId");
