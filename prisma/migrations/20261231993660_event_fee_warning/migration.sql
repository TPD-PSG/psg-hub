-- Events stage 4.3: fee still due at the build, warned once a week before and once on the day
CREATE TABLE "EventFeeWarning" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "eventRecordId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" REAL NOT NULL,
    "sentAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EventFeeWarning_eventRecordId_fkey" FOREIGN KEY ("eventRecordId") REFERENCES "EventRecord" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "EventFeeWarning_eventRecordId_kind_key" ON "EventFeeWarning"("eventRecordId", "kind");
