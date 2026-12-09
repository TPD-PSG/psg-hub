-- CreateTable
CREATE TABLE "StorageBooking" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "number" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pencil',
    "clientId" INTEGER,
    "opportunityId" INTEGER,
    "productionId" INTEGER,
    "contactName" TEXT,
    "contactEmail" TEXT,
    "forWhat" TEXT,
    "startDate" DATETIME NOT NULL,
    "minWeeks" INTEGER NOT NULL DEFAULT 12,
    "discountPct" REAL NOT NULL DEFAULT 0,
    "depositWeeks" INTEGER NOT NULL DEFAULT 12,
    "noticeWeeks" INTEGER NOT NULL DEFAULT 2,
    "staffRate" REAL NOT NULL DEFAULT 27.5,
    "unloadStaff" INTEGER NOT NULL DEFAULT 0,
    "unloadHours" REAL NOT NULL DEFAULT 0,
    "loadOutStaff" INTEGER NOT NULL DEFAULT 0,
    "loadOutHours" REAL NOT NULL DEFAULT 0,
    "notes" TEXT,
    "quoteToken" TEXT,
    "quoteSentAt" DATETIME,
    "acceptedAt" DATETIME,
    "acceptedBy" TEXT,
    "confirmedAt" DATETIME,
    "liveAt" DATETIME,
    "noticeGivenAt" DATETIME,
    "endDate" DATETIME,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StorageBooking_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "StorageBooking_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "StorageBooking_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "StorageBooking_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "StorageBookingSpace" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "bookingId" INTEGER NOT NULL,
    "spaceId" INTEGER NOT NULL,
    "weeklyRate" REAL NOT NULL,
    CONSTRAINT "StorageBookingSpace_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "StorageBooking" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StorageBookingSpace_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "StorageSpace" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "StorageBooking_number_key" ON "StorageBooking"("number");

-- CreateIndex
CREATE UNIQUE INDEX "StorageBooking_quoteToken_key" ON "StorageBooking"("quoteToken");

-- CreateIndex
CREATE INDEX "StorageBooking_clientId_idx" ON "StorageBooking"("clientId");

-- CreateIndex
CREATE INDEX "StorageBooking_status_idx" ON "StorageBooking"("status");

-- CreateIndex
CREATE INDEX "StorageBookingSpace_spaceId_idx" ON "StorageBookingSpace"("spaceId");

-- CreateIndex
CREATE UNIQUE INDEX "StorageBookingSpace_bookingId_spaceId_key" ON "StorageBookingSpace"("bookingId", "spaceId");

