-- Events stage 3.6: dates and sites for roadshows and series; a licence can be for one site
CREATE TABLE "EventSite" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "eventRecordId" INTEGER NOT NULL,
    "day" TEXT NOT NULL,
    "site" TEXT NOT NULL,
    "postcode" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pencilled',
    "crewNeeded" INTEGER,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EventSite_eventRecordId_fkey" FOREIGN KEY ("eventRecordId") REFERENCES "EventRecord" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "EventSite_eventRecordId_day_idx" ON "EventSite"("eventRecordId", "day");
ALTER TABLE "EventLicence" ADD COLUMN "siteId" INTEGER;
