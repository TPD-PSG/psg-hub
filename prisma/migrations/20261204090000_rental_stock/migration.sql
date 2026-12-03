-- CreateTable
CREATE TABLE "RentalSite" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "entityId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RentalSite_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RentalLocation" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "siteId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RentalLocation_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "RentalSite" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RentalCount" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "entityId" INTEGER NOT NULL,
    "scope" TEXT NOT NULL,
    "siteId" INTEGER,
    "locationId" INTEGER,
    "category" TEXT,
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'counting',
    "startedById" INTEGER,
    "closedById" INTEGER,
    "closedAt" DATETIME,
    "result" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RentalCount_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RentalCount_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "RentalSite" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "RentalCount_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "RentalLocation" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "RentalCount_startedById_fkey" FOREIGN KEY ("startedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "RentalCount_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RentalCountScan" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "countId" INTEGER NOT NULL,
    "unitId" INTEGER NOT NULL,
    "locationId" INTEGER,
    "fromLocationId" INTEGER,
    "inCaseId" INTEGER,
    "note" TEXT,
    "scannedById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RentalCountScan_countId_fkey" FOREIGN KEY ("countId") REFERENCES "RentalCount" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RentalCountScan_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "RentalUnit" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RentalCountScan_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "RentalLocation" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "RentalCountScan_fromLocationId_fkey" FOREIGN KEY ("fromLocationId") REFERENCES "RentalLocation" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "RentalCountScan_scannedById_fkey" FOREIGN KEY ("scannedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_RentalUnit" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "productId" INTEGER NOT NULL,
    "barcode" TEXT NOT NULL,
    "serial" TEXT,
    "status" TEXT NOT NULL DEFAULT 'available',
    "containerId" INTEGER,
    "location" TEXT,
    "locationId" INTEGER,
    "purchasedAt" DATETIME,
    "purchaseCost" REAL,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RentalUnit_productId_fkey" FOREIGN KEY ("productId") REFERENCES "RentalProduct" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RentalUnit_containerId_fkey" FOREIGN KEY ("containerId") REFERENCES "RentalUnit" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "RentalUnit_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "RentalLocation" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_RentalUnit" ("barcode", "containerId", "createdAt", "id", "location", "notes", "productId", "purchaseCost", "purchasedAt", "serial", "status", "updatedAt") SELECT "barcode", "containerId", "createdAt", "id", "location", "notes", "productId", "purchaseCost", "purchasedAt", "serial", "status", "updatedAt" FROM "RentalUnit";
DROP TABLE "RentalUnit";
ALTER TABLE "new_RentalUnit" RENAME TO "RentalUnit";
CREATE UNIQUE INDEX "RentalUnit_barcode_key" ON "RentalUnit"("barcode");
CREATE INDEX "RentalUnit_productId_idx" ON "RentalUnit"("productId");
CREATE INDEX "RentalUnit_containerId_idx" ON "RentalUnit"("containerId");
CREATE INDEX "RentalUnit_locationId_idx" ON "RentalUnit"("locationId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "RentalSite_entityId_idx" ON "RentalSite"("entityId");

-- CreateIndex
CREATE UNIQUE INDEX "RentalLocation_code_key" ON "RentalLocation"("code");

-- CreateIndex
CREATE INDEX "RentalLocation_siteId_idx" ON "RentalLocation"("siteId");

-- CreateIndex
CREATE INDEX "RentalCount_entityId_status_idx" ON "RentalCount"("entityId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "RentalCountScan_countId_unitId_key" ON "RentalCountScan"("countId", "unitId");

