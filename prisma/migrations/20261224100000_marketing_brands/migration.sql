
-- CreateTable
CREATE TABLE "MarketingBrand" (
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
    CONSTRAINT "MarketingBrand_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MarketingBrandApprover" (
    "brandId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,

    PRIMARY KEY ("brandId", "userId"),
    CONSTRAINT "MarketingBrandApprover_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "MarketingBrand" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MarketingBrandApprover_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MarketingChannel" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "brandId" INTEGER NOT NULL,
    "platform" TEXT NOT NULL,
    "accountName" TEXT,
    "status" TEXT NOT NULL DEFAULT 'not_connected',
    "tokenExpiresAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MarketingChannel_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "MarketingBrand" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MarketingAdBudget" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "brandId" INTEGER NOT NULL,
    "month" TEXT NOT NULL,
    "cap" REAL NOT NULL,
    CONSTRAINT "MarketingAdBudget_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "MarketingBrand" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MarketingSettings" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT DEFAULT 1,
    "creditDesigner" BOOLEAN NOT NULL DEFAULT true,
    "pauseMissedAds" BOOLEAN NOT NULL DEFAULT true,
    "stopAtCap" BOOLEAN NOT NULL DEFAULT true,
    "emailBatch" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" DATETIME NOT NULL
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_MarketingPost" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "title" TEXT NOT NULL,
    "caption" TEXT,
    "platforms" TEXT NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "scheduledAt" DATETIME,
    "publishedAt" DATETIME,
    "productionId" INTEGER,
    "imageUrl" TEXT,
    "link" TEXT,
    "tags" TEXT,
    "notes" TEXT,
    "createdByUserId" INTEGER,
    "brandId" INTEGER,
    "channel" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MarketingPost_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "MarketingPost_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "MarketingPost_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "MarketingBrand" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_MarketingPost" ("caption", "createdAt", "createdByUserId", "id", "imageUrl", "link", "notes", "platforms", "productionId", "publishedAt", "scheduledAt", "status", "tags", "title", "updatedAt") SELECT "caption", "createdAt", "createdByUserId", "id", "imageUrl", "link", "notes", "platforms", "productionId", "publishedAt", "scheduledAt", "status", "tags", "title", "updatedAt" FROM "MarketingPost";
DROP TABLE "MarketingPost";
ALTER TABLE "new_MarketingPost" RENAME TO "MarketingPost";
CREATE INDEX "MarketingPost_brandId_scheduledAt_idx" ON "MarketingPost"("brandId", "scheduledAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "MarketingChannel_brandId_platform_key" ON "MarketingChannel"("brandId", "platform");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingAdBudget_brandId_month_key" ON "MarketingAdBudget"("brandId", "month");


-- The three brands to start with (voices are starting points, edited in Brands, budgets & approvers)
INSERT INTO "MarketingBrand" ("name", "color", "voice", "sortOrder", "updatedAt", "entityId") VALUES
  ('PSG', '#a5b4fc', 'Direct, confident, practical. Short headlines.', 1, CURRENT_TIMESTAMP,
    (SELECT "id" FROM "Entity" WHERE "name" LIKE 'Production Solutions Group%' ORDER BY "id" LIMIT 1)),
  ('The Workshop Stoke', '#6ee7b7', 'Hands-on, craft-proud, behind the scenes. Uses TWS branding.', 2, CURRENT_TIMESTAMP,
    (SELECT "id" FROM "Entity" WHERE "slug" = 'tws' OR "name" LIKE '%Workshop%' ORDER BY "id" LIMIT 1)),
  ('PSG Rentals & Crew', '#fdba74', 'Helpful, quick, price-led. Links to Shopify.', 3, CURRENT_TIMESTAMP,
    (SELECT "id" FROM "Entity" WHERE "name" LIKE '%Rental%' ORDER BY "id" LIMIT 1));

INSERT INTO "MarketingChannel" ("brandId", "platform")
  SELECT b."id", c."p" FROM "MarketingBrand" b JOIN (
    SELECT 'PSG' AS "n", 'linkedin' AS "p" UNION ALL SELECT 'PSG', 'facebook' UNION ALL SELECT 'PSG', 'instagram' UNION ALL SELECT 'PSG', 'blog'
    UNION ALL SELECT 'The Workshop Stoke', 'instagram' UNION ALL SELECT 'The Workshop Stoke', 'linkedin'
    UNION ALL SELECT 'PSG Rentals & Crew', 'instagram' UNION ALL SELECT 'PSG Rentals & Crew', 'facebook' UNION ALL SELECT 'PSG Rentals & Crew', 'google_ads'
  ) c ON c."n" = b."name";

INSERT INTO "MarketingSettings" ("id", "updatedAt") VALUES (1, CURRENT_TIMESTAMP);

-- Posts from the old Marketing page move in as PSG drafts (published ones are kept as posted).
-- A post planned for several platforms becomes one post per platform.
INSERT INTO "MarketingPost" ("title", "caption", "platforms", "status", "scheduledAt", "publishedAt", "productionId", "imageUrl", "link", "tags", "notes", "createdByUserId", "createdAt", "updatedAt", "channel")
  SELECT p."title", p."caption", p."platforms", p."status", p."scheduledAt", p."publishedAt", p."productionId", p."imageUrl", p."link", p."tags", p."notes", p."createdByUserId", p."createdAt", p."updatedAt", j."value"
  FROM "MarketingPost" p, json_each(CASE WHEN json_valid(p."platforms") THEN p."platforms" ELSE '[]' END) j
  WHERE j."key" > 0;
UPDATE "MarketingPost" SET "channel" = json_extract("platforms", '$[0]')
  WHERE "channel" IS NULL AND json_valid("platforms") AND json_array_length("platforms") > 0;
UPDATE "MarketingPost" SET
  "brandId" = (SELECT "id" FROM "MarketingBrand" WHERE "name" = 'PSG'),
  "status" = CASE WHEN "status" = 'published' THEN 'posted' ELSE 'draft' END;
