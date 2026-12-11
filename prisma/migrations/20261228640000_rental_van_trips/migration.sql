-- Rentals website stage 6 (11 Dec 2026): vans already going your way
-- AlterTable
ALTER TABLE "RentalHire" ADD COLUMN "vanTripId" INTEGER;

-- CreateTable
CREATE TABLE "RentalVanTrip" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "source" TEXT NOT NULL DEFAULT 'night_run',
    "externalId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "town" TEXT NOT NULL,
    "postcode" TEXT,
    "fromTown" TEXT,
    "note" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" DATETIME NOT NULL
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_RentalOfferSettings" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "entityId" INTEGER NOT NULL,
    "quietPct" REAL NOT NULL DEFAULT 25,
    "veryQuietPct" REAL NOT NULL DEFAULT 40,
    "autoFill" BOOLEAN NOT NULL DEFAULT true,
    "emailApprovers" TEXT NOT NULL DEFAULT '[]',
    "emailAutoDraft" BOOLEAN NOT NULL DEFAULT true,
    "vanPct" REAL NOT NULL DEFAULT 30,
    CONSTRAINT "RentalOfferSettings_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_RentalOfferSettings" ("autoFill", "emailApprovers", "emailAutoDraft", "entityId", "id", "quietPct", "veryQuietPct") SELECT "autoFill", "emailApprovers", "emailAutoDraft", "entityId", "id", "quietPct", "veryQuietPct" FROM "RentalOfferSettings";
DROP TABLE "RentalOfferSettings";
ALTER TABLE "new_RentalOfferSettings" RENAME TO "RentalOfferSettings";
CREATE UNIQUE INDEX "RentalOfferSettings_entityId_key" ON "RentalOfferSettings"("entityId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "RentalVanTrip_day_idx" ON "RentalVanTrip"("day");

-- CreateIndex
CREATE UNIQUE INDEX "RentalVanTrip_source_externalId_key" ON "RentalVanTrip"("source", "externalId");

