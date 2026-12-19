-- Events stage 4.5: wrap-up
ALTER TABLE "EventRecord" ADD COLUMN "wrap" TEXT;
ALTER TABLE "EventRecord" ADD COLUMN "extrasSent" TEXT;
ALTER TABLE "EventRecord" ADD COLUMN "extrasSentAt" DATETIME;
ALTER TABLE "EventRecord" ADD COLUMN "extrasSentBy" TEXT;
ALTER TABLE "EventRecord" ADD COLUMN "closedAt" DATETIME;
ALTER TABLE "EventRecord" ADD COLUMN "closedBy" TEXT;
ALTER TABLE "EventRecord" ADD COLUMN "closeMargin" REAL;
ALTER TABLE "EventRecord" ADD COLUMN "rebookId" INTEGER;

CREATE TABLE "EventRating" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "eventRecordId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'supplier',
    "supplierId" INTEGER,
    "name" TEXT NOT NULL,
    "score" REAL NOT NULL,
    "note" TEXT,
    "byUserId" INTEGER NOT NULL,
    "byName" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EventRating_eventRecordId_fkey" FOREIGN KEY ("eventRecordId") REFERENCES "EventRecord" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "EventRating_eventRecordId_kind_name_key" ON "EventRating"("eventRecordId", "kind", "name");
