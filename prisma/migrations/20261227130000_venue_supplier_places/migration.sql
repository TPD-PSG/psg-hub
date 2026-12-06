-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Venue" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "city" TEXT,
    "address" TEXT,
    "postcode" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "website" TEXT,
    "capacity" INTEGER,
    "techNotes" TEXT,
    "techSpecs" TEXT,
    "techSpecFile" TEXT,
    "techSpecFileKey" TEXT,
    "techSpecName" TEXT,
    "techSpecMime" TEXT,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "aliases" TEXT,
    "operator" TEXT,
    "country" TEXT NOT NULL DEFAULT 'GB',
    "techSpecDate" DATETIME,
    "checkedAt" TEXT,
    "sizesToCheck" TEXT,
    "sizesReadAt" DATETIME,
    "supplierId" INTEGER,
    CONSTRAINT "Venue_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Venue" ("address", "aliases", "capacity", "checkedAt", "city", "country", "createdAt", "email", "id", "name", "notes", "operator", "phone", "postcode", "sizesReadAt", "sizesToCheck", "techNotes", "techSpecDate", "techSpecFile", "techSpecFileKey", "techSpecMime", "techSpecName", "techSpecs", "type", "updatedAt", "website") SELECT "address", "aliases", "capacity", "checkedAt", "city", "country", "createdAt", "email", "id", "name", "notes", "operator", "phone", "postcode", "sizesReadAt", "sizesToCheck", "techNotes", "techSpecDate", "techSpecFile", "techSpecFileKey", "techSpecMime", "techSpecName", "techSpecs", "type", "updatedAt", "website" FROM "Venue";
DROP TABLE "Venue";
ALTER TABLE "new_Venue" RENAME TO "Venue";
CREATE INDEX "Venue_updatedAt_idx" ON "Venue"("updatedAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

