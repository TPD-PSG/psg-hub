-- Events stage 4.1: client funds (funds calls, supplier invoices paid from the client's money, refunds, files)
ALTER TABLE "EventRecord" ADD COLUMN "fundLimit" REAL;
ALTER TABLE "EventRecord" ADD COLUMN "fundSignedOffAt" DATETIME;
ALTER TABLE "EventRecord" ADD COLUMN "fundSignedOffBy" TEXT;
CREATE TABLE "EventFundCall" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "eventRecordId" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "amount" REAL NOT NULL,
    "dueKind" TEXT NOT NULL DEFAULT 'date',
    "dueDate" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "sentAt" DATETIME,
    "receivedAt" DATETIME,
    "receivedAmount" REAL,
    "reference" TEXT,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EventFundCall_eventRecordId_fkey" FOREIGN KEY ("eventRecordId") REFERENCES "EventRecord" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "EventFundCall_eventRecordId_idx" ON "EventFundCall"("eventRecordId");
CREATE TABLE "EventFundPayment" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "eventRecordId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'supplier',
    "supplierId" INTEGER,
    "payee" TEXT NOT NULL,
    "what" TEXT,
    "reference" TEXT,
    "amount" REAL NOT NULL,
    "dueDate" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'approved',
    "clientOkAt" DATETIME,
    "clientOkBy" TEXT,
    "paidAt" DATETIME,
    "paidRef" TEXT,
    "notes" TEXT,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EventFundPayment_eventRecordId_fkey" FOREIGN KEY ("eventRecordId") REFERENCES "EventRecord" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "EventFundPayment_eventRecordId_idx" ON "EventFundPayment"("eventRecordId");
CREATE TABLE "EventFundFile" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "paymentId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "fileKey" TEXT,
    "data" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EventFundFile_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "EventFundPayment" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "EventFundFile_paymentId_idx" ON "EventFundFile"("paymentId");
