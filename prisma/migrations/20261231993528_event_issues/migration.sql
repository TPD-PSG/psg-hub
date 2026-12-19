-- Events stage 3.3: live issues on the day, with photos
CREATE TABLE "EventIssue" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "eventRecordId" INTEGER NOT NULL,
    "day" TEXT NOT NULL,
    "time" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "place" TEXT,
    "status" TEXT NOT NULL DEFAULT 'open',
    "action" TEXT,
    "fromPhone" BOOLEAN NOT NULL DEFAULT false,
    "reportedById" INTEGER,
    "reportedByName" TEXT NOT NULL,
    "doneAt" DATETIME,
    "doneById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EventIssue_eventRecordId_fkey" FOREIGN KEY ("eventRecordId") REFERENCES "EventRecord" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "EventIssue_eventRecordId_day_idx" ON "EventIssue"("eventRecordId", "day");

CREATE TABLE "EventIssuePhoto" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "issueId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "fileKey" TEXT,
    "data" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EventIssuePhoto_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "EventIssue" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
