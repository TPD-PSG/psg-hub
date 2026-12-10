-- CreateTable
CREATE TABLE "StorageRun" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "month" TEXT NOT NULL,
    "sentAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentById" INTEGER,
    CONSTRAINT "StorageRun_sentById_fkey" FOREIGN KEY ("sentById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "StorageCharge" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "runId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "party" TEXT NOT NULL,
    "clientId" INTEGER,
    "net" REAL NOT NULL,
    "invoiceId" INTEGER,
    CONSTRAINT "StorageCharge_runId_fkey" FOREIGN KEY ("runId") REFERENCES "StorageRun" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StorageCharge_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "StorageCharge_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "CompanyInvoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "StorageChargeLine" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "chargeId" INTEGER NOT NULL,
    "bookingId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "periodFrom" DATETIME,
    "periodTo" DATETIME,
    "quantity" REAL NOT NULL,
    "unitPrice" REAL NOT NULL,
    "amount" REAL NOT NULL,
    "moveId" INTEGER,
    CONSTRAINT "StorageChargeLine_chargeId_fkey" FOREIGN KEY ("chargeId") REFERENCES "StorageCharge" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StorageChargeLine_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "StorageBooking" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StorageChargeLine_moveId_fkey" FOREIGN KEY ("moveId") REFERENCES "StorageMove" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_StorageBooking" (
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
    "depositInvoiceId" INTEGER,
    "depositClearedAt" DATETIME,
    "depositClearedBy" TEXT,
    "depositWarnedAt" DATETIME,
    "billTo" TEXT NOT NULL DEFAULT 'client',
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StorageBooking_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "StorageBooking_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "StorageBooking_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "StorageBooking_depositInvoiceId_fkey" FOREIGN KEY ("depositInvoiceId") REFERENCES "CompanyInvoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "StorageBooking_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_StorageBooking" ("acceptedAt", "acceptedBy", "clientId", "confirmedAt", "contactEmail", "contactName", "createdAt", "createdById", "depositClearedAt", "depositClearedBy", "depositInvoiceId", "depositWarnedAt", "depositWeeks", "discountPct", "endDate", "forWhat", "id", "liveAt", "loadOutHours", "loadOutStaff", "minWeeks", "notes", "noticeGivenAt", "noticeWeeks", "number", "opportunityId", "productionId", "quoteSentAt", "quoteToken", "staffRate", "startDate", "status", "unloadHours", "unloadStaff", "updatedAt") SELECT "acceptedAt", "acceptedBy", "clientId", "confirmedAt", "contactEmail", "contactName", "createdAt", "createdById", "depositClearedAt", "depositClearedBy", "depositInvoiceId", "depositWarnedAt", "depositWeeks", "discountPct", "endDate", "forWhat", "id", "liveAt", "loadOutHours", "loadOutStaff", "minWeeks", "notes", "noticeGivenAt", "noticeWeeks", "number", "opportunityId", "productionId", "quoteSentAt", "quoteToken", "staffRate", "startDate", "status", "unloadHours", "unloadStaff", "updatedAt" FROM "StorageBooking";
DROP TABLE "StorageBooking";
ALTER TABLE "new_StorageBooking" RENAME TO "StorageBooking";
CREATE UNIQUE INDEX "StorageBooking_number_key" ON "StorageBooking"("number");
CREATE UNIQUE INDEX "StorageBooking_quoteToken_key" ON "StorageBooking"("quoteToken");
CREATE UNIQUE INDEX "StorageBooking_depositInvoiceId_key" ON "StorageBooking"("depositInvoiceId");
CREATE INDEX "StorageBooking_clientId_idx" ON "StorageBooking"("clientId");
CREATE INDEX "StorageBooking_status_idx" ON "StorageBooking"("status");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "StorageRun_month_idx" ON "StorageRun"("month");

-- CreateIndex
CREATE UNIQUE INDEX "StorageCharge_invoiceId_key" ON "StorageCharge"("invoiceId");

-- CreateIndex
CREATE INDEX "StorageCharge_runId_idx" ON "StorageCharge"("runId");

-- CreateIndex
CREATE INDEX "StorageChargeLine_chargeId_idx" ON "StorageChargeLine"("chargeId");

-- CreateIndex
CREATE INDEX "StorageChargeLine_bookingId_idx" ON "StorageChargeLine"("bookingId");

