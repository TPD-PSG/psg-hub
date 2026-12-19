-- Events stage 3.1: run sheets per day, radio channels and site contacts
ALTER TABLE "EventRecord" ADD COLUMN "radioChannels" TEXT;
ALTER TABLE "EventRecord" ADD COLUMN "siteContacts" TEXT;
CREATE TABLE "EventRunSheet" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "eventRecordId" INTEGER NOT NULL,
    "day" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "rows" TEXT NOT NULL DEFAULT '[]',
    "notes" TEXT,
    "publishedAt" DATETIME,
    "publishedById" INTEGER,
    "updatedById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EventRunSheet_eventRecordId_fkey" FOREIGN KEY ("eventRecordId") REFERENCES "EventRecord" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "EventRunSheet_eventRecordId_day_key" ON "EventRunSheet"("eventRecordId", "day");
