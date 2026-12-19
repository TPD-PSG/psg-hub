-- Events stage 2.5: the PSG Event T&Cs, contracts and variations signed online, insurance
ALTER TABLE "EventRecord" ADD COLUMN "insurance" TEXT;
CREATE TABLE "EventTerms" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "version" INTEGER NOT NULL,
    "body" TEXT NOT NULL,
    "cancellation" TEXT NOT NULL,
    "publishedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedById" INTEGER,
    "publishedName" TEXT
);
CREATE UNIQUE INDEX "EventTerms_version_key" ON "EventTerms"("version");
CREATE TABLE "EventContract" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "eventRecordId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'contract',
    "number" INTEGER NOT NULL DEFAULT 0,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "amount" REAL,
    "termsVersion" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "code" TEXT,
    "sentAt" DATETIME,
    "sentTo" TEXT,
    "sentById" INTEGER,
    "emailed" BOOLEAN NOT NULL DEFAULT false,
    "partyName" TEXT,
    "partySignedName" TEXT,
    "partyPosition" TEXT,
    "partySignature" TEXT,
    "partySignedAt" DATETIME,
    "partySignedIp" TEXT,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EventContract_eventRecordId_fkey" FOREIGN KEY ("eventRecordId") REFERENCES "EventRecord" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "EventContract_code_key" ON "EventContract"("code");
CREATE INDEX "EventContract_eventRecordId_idx" ON "EventContract"("eventRecordId");
