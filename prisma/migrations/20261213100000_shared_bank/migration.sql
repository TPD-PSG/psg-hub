-- Cash flow (6 Dec 2026): companies that use another company's bank account
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Entity" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "bankWithId" INTEGER,
    "name" TEXT NOT NULL,
    "confirmAlertUserIds" TEXT,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "hasSpace" BOOLEAN NOT NULL DEFAULT false,
    "slug" TEXT,
    "shortName" TEXT,
    "color" TEXT,
    "logoKey" TEXT,
    "logoData" TEXT,
    "logoMime" TEXT,
    "address" TEXT,
    "rentalTerms" TEXT,
    "phone" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "hsReportToken" TEXT,
    "spaceKind" TEXT NOT NULL DEFAULT 'workshop',
    CONSTRAINT "Entity_bankWithId_fkey" FOREIGN KEY ("bankWithId") REFERENCES "Entity" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Entity" ("address", "archived", "color", "confirmAlertUserIds", "createdAt", "hasSpace", "hsReportToken", "id", "logoData", "logoKey", "logoMime", "name", "phone", "rentalTerms", "shortName", "slug", "sortOrder", "spaceKind", "updatedAt") SELECT "address", "archived", "color", "confirmAlertUserIds", "createdAt", "hasSpace", "hsReportToken", "id", "logoData", "logoKey", "logoMime", "name", "phone", "rentalTerms", "shortName", "slug", "sortOrder", "spaceKind", "updatedAt" FROM "Entity";
DROP TABLE "Entity";
ALTER TABLE "new_Entity" RENAME TO "Entity";
CREATE UNIQUE INDEX "Entity_name_key" ON "Entity"("name");
CREATE UNIQUE INDEX "Entity_slug_key" ON "Entity"("slug");
CREATE UNIQUE INDEX "Entity_hsReportToken_key" ON "Entity"("hsReportToken");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

