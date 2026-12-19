-- Events stage 2.1: the events supplier directory (status, certificates) and each event's supplier bookings
ALTER TABLE "Supplier" ADD COLUMN "eventsStatus" TEXT;
ALTER TABLE "Supplier" ADD COLUMN "eventsWhat" TEXT;

CREATE TABLE "SupplierCertificate" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "supplierId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "reference" TEXT,
    "receivedAt" DATETIME,
    "expiresAt" DATETIME,
    "windLimitMph" INTEGER,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SupplierCertificate_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "SupplierCertificate_supplierId_idx" ON "SupplierCertificate"("supplierId");

CREATE TABLE "EventBooking" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "eventRecordId" INTEGER NOT NULL,
    "supplierId" INTEGER,
    "supplierName" TEXT,
    "what" TEXT NOT NULL,
    "arriveAt" DATETIME,
    "leaveAt" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'to_book',
    "amount" REAL,
    "budgetLineId" INTEGER,
    "purchaseOrderId" INTEGER,
    "notes" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EventBooking_eventRecordId_fkey" FOREIGN KEY ("eventRecordId") REFERENCES "EventRecord" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "EventBooking_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "EventBooking_purchaseOrderId_key" ON "EventBooking"("purchaseOrderId");
CREATE INDEX "EventBooking_eventRecordId_idx" ON "EventBooking"("eventRecordId");

CREATE TABLE "EventBookingQuote" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "bookingId" INTEGER NOT NULL,
    "supplierId" INTEGER,
    "supplierName" TEXT,
    "amount" REAL NOT NULL,
    "note" TEXT,
    "chosen" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EventBookingQuote_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "EventBooking" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "EventBookingQuote_bookingId_idx" ON "EventBookingQuote"("bookingId");
