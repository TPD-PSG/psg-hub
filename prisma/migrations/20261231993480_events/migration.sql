-- 19 Dec 2026: Events (build plan). An event sits on a production row; eventOnly keeps it out of Productions
ALTER TABLE "Production" ADD COLUMN "eventOnly" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "EventRecord" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "productionId" INTEGER NOT NULL,
    "number" TEXT,
    "eventType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pencilled',
    "clientType" TEXT,
    "bookedVia" TEXT,
    "contactName" TEXT,
    "liveStart" DATETIME,
    "liveEnd" DATETIME,
    "capacity" INTEGER,
    "value" REAL,
    "marginTarget" REAL,
    "template" TEXT,
    "pmManaged" BOOLEAN NOT NULL DEFAULT false,
    "pmOnAt" DATETIME,
    "sections" TEXT,
    "eventsLeadId" INTEGER,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EventRecord_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "EventRecord_productionId_key" ON "EventRecord"("productionId");
CREATE UNIQUE INDEX "EventRecord_number_key" ON "EventRecord"("number");
CREATE INDEX "EventRecord_status_idx" ON "EventRecord"("status");
