-- Events stage 4.4: income (sponsors, traders and concessions, fundraising)
ALTER TABLE "EventRecord" ADD COLUMN "fundraiseTarget" REAL;
CREATE TABLE "EventSponsor" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "eventRecordId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "contact" TEXT,
    "email" TEXT,
    "benefits" TEXT,
    "value" REAL,
    "status" TEXT NOT NULL DEFAULT 'talking',
    "invoiceRef" TEXT,
    "invoicedAt" DATETIME,
    "paidAt" DATETIME,
    "logoName" TEXT,
    "logoMime" TEXT,
    "logoKey" TEXT,
    "logoData" TEXT NOT NULL DEFAULT '',
    "logoStatus" TEXT NOT NULL DEFAULT 'none',
    "logoBy" TEXT,
    "logoNote" TEXT,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EventSponsor_eventRecordId_fkey" FOREIGN KEY ("eventRecordId") REFERENCES "EventRecord" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "EventSponsor_eventRecordId_idx" ON "EventSponsor"("eventRecordId");
CREATE TABLE "EventTrader" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "eventRecordId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'food',
    "contact" TEXT,
    "email" TEXT,
    "pitch" TEXT,
    "size" TEXT,
    "fee" REAL,
    "percent" REAL,
    "gas" BOOLEAN NOT NULL DEFAULT false,
    "paperwork" TEXT,
    "status" TEXT NOT NULL DEFAULT 'applied',
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EventTrader_eventRecordId_fkey" FOREIGN KEY ("eventRecordId") REFERENCES "EventRecord" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "EventTrader_eventRecordId_idx" ON "EventTrader"("eventRecordId");
CREATE TABLE "EventFundraise" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "eventRecordId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'donation',
    "label" TEXT NOT NULL,
    "donor" TEXT,
    "winner" TEXT,
    "amount" REAL NOT NULL DEFAULT 0,
    "paid" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EventFundraise_eventRecordId_fkey" FOREIGN KEY ("eventRecordId") REFERENCES "EventRecord" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "EventFundraise_eventRecordId_idx" ON "EventFundraise"("eventRecordId");
