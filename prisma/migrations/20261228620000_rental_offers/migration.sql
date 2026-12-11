-- Rentals website stage 4 (11 Dec 2026): weekly offers, their kit, and the suggested discounts
-- CreateTable
CREATE TABLE "RentalOffer" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "entityId" INTEGER NOT NULL,
    "startsOn" DATETIME NOT NULL,
    "endsOn" DATETIME NOT NULL,
    "allPct" REAL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "approvedAt" DATETIME,
    "approvedById" INTEGER,
    "autoFilled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RentalOffer_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RentalOfferItem" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "offerId" INTEGER NOT NULL,
    "productId" INTEGER NOT NULL,
    "pct" REAL,
    "quietDays" INTEGER,
    CONSTRAINT "RentalOfferItem_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "RentalOffer" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RentalOfferItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "RentalProduct" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RentalOfferSettings" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "entityId" INTEGER NOT NULL,
    "quietPct" REAL NOT NULL DEFAULT 25,
    "veryQuietPct" REAL NOT NULL DEFAULT 40,
    "autoFill" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "RentalOfferSettings_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "RentalOffer_entityId_endsOn_idx" ON "RentalOffer"("entityId", "endsOn");

-- CreateIndex
CREATE INDEX "RentalOfferItem_productId_idx" ON "RentalOfferItem"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "RentalOfferItem_offerId_productId_key" ON "RentalOfferItem"("offerId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "RentalOfferSettings_entityId_key" ON "RentalOfferSettings"("entityId");

