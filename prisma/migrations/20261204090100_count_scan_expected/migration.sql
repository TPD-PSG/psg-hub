-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_RentalCountScan" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "countId" INTEGER NOT NULL,
    "unitId" INTEGER NOT NULL,
    "locationId" INTEGER,
    "fromLocationId" INTEGER,
    "inCaseId" INTEGER,
    "wasExpected" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "scannedById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RentalCountScan_countId_fkey" FOREIGN KEY ("countId") REFERENCES "RentalCount" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RentalCountScan_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "RentalUnit" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RentalCountScan_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "RentalLocation" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "RentalCountScan_fromLocationId_fkey" FOREIGN KEY ("fromLocationId") REFERENCES "RentalLocation" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "RentalCountScan_scannedById_fkey" FOREIGN KEY ("scannedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_RentalCountScan" ("countId", "createdAt", "fromLocationId", "id", "inCaseId", "locationId", "note", "scannedById", "unitId") SELECT "countId", "createdAt", "fromLocationId", "id", "inCaseId", "locationId", "note", "scannedById", "unitId" FROM "RentalCountScan";
DROP TABLE "RentalCountScan";
ALTER TABLE "new_RentalCountScan" RENAME TO "RentalCountScan";
CREATE UNIQUE INDEX "RentalCountScan_countId_unitId_key" ON "RentalCountScan"("countId", "unitId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

