-- Events stage 4.2: the client view (access by email, things shared with the client, messages, key dates)
ALTER TABLE "EventRecord" ADD COLUMN "clientDates" TEXT;
CREATE TABLE "EventClientAccess" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "eventRecordId" INTEGER NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'client',
    "invitedById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EventClientAccess_eventRecordId_fkey" FOREIGN KEY ("eventRecordId") REFERENCES "EventRecord" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "EventClientAccess_eventRecordId_email_key" ON "EventClientAccess"("eventRecordId", "email");
CREATE TABLE "EventClientItem" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "eventRecordId" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'signoff',
    "note" TEXT,
    "fileName" TEXT,
    "fileMime" TEXT,
    "fileKey" TEXT,
    "fileData" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'open',
    "decidedAt" DATETIME,
    "decidedBy" TEXT,
    "comment" TEXT,
    "sharedById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EventClientItem_eventRecordId_fkey" FOREIGN KEY ("eventRecordId") REFERENCES "EventRecord" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "EventClientItem_eventRecordId_idx" ON "EventClientItem"("eventRecordId");
CREATE TABLE "EventClientMessage" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "eventRecordId" INTEGER NOT NULL,
    "fromClient" BOOLEAN NOT NULL DEFAULT false,
    "userId" INTEGER,
    "name" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EventClientMessage_eventRecordId_fkey" FOREIGN KEY ("eventRecordId") REFERENCES "EventRecord" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "EventClientMessage_eventRecordId_idx" ON "EventClientMessage"("eventRecordId");
