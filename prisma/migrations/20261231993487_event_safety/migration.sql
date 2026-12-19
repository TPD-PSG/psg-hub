-- Events stage 2.3: safety and licensing
ALTER TABLE "EventRecord" ADD COLUMN "emp" TEXT;
ALTER TABLE "EventRecord" ADD COLUMN "safetyNumbers" TEXT;
CREATE TABLE "EventLicence" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "eventRecordId" INTEGER NOT NULL,
    "what" TEXT NOT NULL,
    "dateKind" TEXT NOT NULL DEFAULT 'by',
    "date" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'to_apply',
    "reference" TEXT,
    "notes" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EventLicence_eventRecordId_fkey" FOREIGN KEY ("eventRecordId") REFERENCES "EventRecord" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "EventLicence_eventRecordId_idx" ON "EventLicence"("eventRecordId");
