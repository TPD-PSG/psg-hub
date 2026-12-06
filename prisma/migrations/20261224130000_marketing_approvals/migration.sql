-- CreateTable
CREATE TABLE "MarketingAudit" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" INTEGER,
    "action" TEXT NOT NULL,
    "postId" INTEGER,
    "batchId" INTEGER,
    "brandName" TEXT,
    "channel" TEXT,
    "title" TEXT,
    "detail" TEXT,
    CONSTRAINT "MarketingAudit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_MarketingBrand" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "color" TEXT,
    "voice" TEXT,
    "guidance" TEXT,
    "entityId" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "accountsFromId" INTEGER,
    CONSTRAINT "MarketingBrand_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "MarketingBrand_accountsFromId_fkey" FOREIGN KEY ("accountsFromId") REFERENCES "MarketingBrand" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_MarketingBrand" ("active", "color", "createdAt", "entityId", "guidance", "id", "name", "sortOrder", "updatedAt", "voice") SELECT "active", "color", "createdAt", "entityId", "guidance", "id", "name", "sortOrder", "updatedAt", "voice" FROM "MarketingBrand";
DROP TABLE "MarketingBrand";
ALTER TABLE "new_MarketingBrand" RENAME TO "MarketingBrand";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "MarketingAudit_postId_idx" ON "MarketingAudit"("postId");

-- CreateIndex
CREATE INDEX "MarketingAudit_batchId_idx" ON "MarketingAudit"("batchId");


-- Rentals & Crew is a PSG division: its own voice, approvers and ad budget, on PSG's accounts
INSERT OR IGNORE INTO "MarketingChannel" ("brandId", "platform")
  SELECT p."id", c."platform" FROM "MarketingBrand" p, "MarketingChannel" c JOIN "MarketingBrand" r ON r."id" = c."brandId"
  WHERE p."name" = 'PSG' AND r."name" = 'PSG Rentals & Crew';
UPDATE "MarketingBrand" SET
  "accountsFromId" = (SELECT "id" FROM "MarketingBrand" WHERE "name" = 'PSG' ORDER BY "id" LIMIT 1),
  "entityId" = COALESCE((SELECT "entityId" FROM "MarketingBrand" WHERE "name" = 'PSG' ORDER BY "id" LIMIT 1), "entityId")
  WHERE "name" = 'PSG Rentals & Crew';
