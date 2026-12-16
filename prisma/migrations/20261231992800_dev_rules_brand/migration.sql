-- CreateTable
CREATE TABLE "DevLegalDoc" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "appId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT,
    "version" TEXT NOT NULL,
    "effectiveOn" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'live',
    "url" TEXT,
    "note" TEXT,
    "fileName" TEXT,
    "fileMime" TEXT,
    "fileSize" INTEGER,
    "fileKey" TEXT,
    "fileData" TEXT,
    "addedBy" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DevLegalDoc_appId_fkey" FOREIGN KEY ("appId") REFERENCES "DevApp" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DevDecision" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "appId" INTEGER NOT NULL,
    "decidedOn" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "why" TEXT,
    "who" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DevDecision_appId_fkey" FOREIGN KEY ("appId") REFERENCES "DevApp" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DevPrice" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "appId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "price" TEXT NOT NULL,
    "fromDate" TEXT,
    "untilDate" TEXT,
    "note" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DevPrice_appId_fkey" FOREIGN KEY ("appId") REFERENCES "DevApp" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_DevApp" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "group" TEXT NOT NULL,
    "stage" TEXT NOT NULL DEFAULT 'ideas',
    "tagline" TEXT,
    "whatItDoes" TEXT,
    "whoUses" TEXT,
    "money" TEXT,
    "company" TEXT,
    "domains" TEXT NOT NULL DEFAULT '[]',
    "repo" TEXT,
    "testUrl" TEXT,
    "liveUrl" TEXT,
    "iconUrl" TEXT,
    "initials" TEXT,
    "colour" TEXT,
    "nextMilestone" TEXT,
    "target" TEXT,
    "feedKey" TEXT,
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "stageChangedAt" DATETIME,
    "whiteboardUrl" TEXT,
    "roadmapMovedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "supportEmail" TEXT,
    "hosting" TEXT,
    "payments" TEXT,
    "revenueSage" REAL,
    "revenueSageMonth" TEXT,
    "brandId" INTEGER,
    "psgLine" BOOLEAN NOT NULL DEFAULT true,
    "taglines" TEXT NOT NULL DEFAULT '[]',
    "childrensData" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "DevApp_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "MarketingBrand" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_DevApp" ("colour", "company", "createdAt", "domains", "feedKey", "group", "hosting", "iconUrl", "id", "initials", "key", "liveUrl", "money", "name", "nextMilestone", "payments", "pinned", "repo", "revenueSage", "revenueSageMonth", "roadmapMovedAt", "sortOrder", "stage", "stageChangedAt", "supportEmail", "tagline", "target", "testUrl", "updatedAt", "whatItDoes", "whiteboardUrl", "whoUses") SELECT "colour", "company", "createdAt", "domains", "feedKey", "group", "hosting", "iconUrl", "id", "initials", "key", "liveUrl", "money", "name", "nextMilestone", "payments", "pinned", "repo", "revenueSage", "revenueSageMonth", "roadmapMovedAt", "sortOrder", "stage", "stageChangedAt", "supportEmail", "tagline", "target", "testUrl", "updatedAt", "whatItDoes", "whiteboardUrl", "whoUses" FROM "DevApp";
DROP TABLE "DevApp";
ALTER TABLE "new_DevApp" RENAME TO "DevApp";
CREATE UNIQUE INDEX "DevApp_key_key" ON "DevApp"("key");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "DevLegalDoc_appId_kind_idx" ON "DevLegalDoc"("appId", "kind");

-- CreateIndex
CREATE INDEX "DevDecision_appId_idx" ON "DevDecision"("appId");

-- CreateIndex
CREATE INDEX "DevPrice_appId_idx" ON "DevPrice"("appId");


-- Data (hand-written): link apps to their Marketing brands, Ticketnest doesn't carry "A Production Solutions Group
-- product", Stagestruck holds children's data, and the legal pages found on the launching apps' sites on 15 Dec 2026
UPDATE "DevApp" SET "brandId" = (SELECT "id" FROM "MarketingBrand" WHERE "name" = 'x-over' ORDER BY "id" LIMIT 1) WHERE "key" = 'x-over' AND "brandId" IS NULL;
UPDATE "DevApp" SET "brandId" = (SELECT "id" FROM "MarketingBrand" WHERE "name" = 'Night Run' ORDER BY "id" LIMIT 1) WHERE "key" = 'nightrun' AND "brandId" IS NULL;
UPDATE "DevApp" SET "brandId" = (SELECT "id" FROM "MarketingBrand" WHERE "name" = 'Stagecycle' ORDER BY "id" LIMIT 1) WHERE "key" = 'stagecycle' AND "brandId" IS NULL;
UPDATE "DevApp" SET "brandId" = (SELECT "id" FROM "MarketingBrand" WHERE "name" = 'PSG' ORDER BY "id" LIMIT 1) WHERE "key" = 'psg-hub' AND "brandId" IS NULL;
UPDATE "DevApp" SET "psgLine" = false WHERE "key" = 'ticketnest';
UPDATE "DevApp" SET "childrensData" = true WHERE "key" = 'stagestruck';
INSERT INTO "DevLegalDoc" ("appId", "kind", "title", "version", "effectiveOn", "status", "url", "note", "addedBy", "createdAt", "updatedAt")
SELECT "id", 'privacy', 'Holding page', '0.1', '2026-12-01', 'live', 'https://ticketnest.uk/privacy', 'Covers the holding page''s sign-up forms and cookies only. The page says "Last updated December 2026" (no day). A full policy is due at launch.', 'Hub (found on the site)', strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM "DevApp" WHERE "key" = 'ticketnest' AND NOT EXISTS (SELECT 1 FROM "DevLegalDoc" d JOIN "DevApp" a ON a."id" = d."appId" WHERE a."key" = 'ticketnest');
INSERT INTO "DevLegalDoc" ("appId", "kind", "title", "version", "effectiveOn", "status", "url", "note", "addedBy", "createdAt", "updatedAt")
SELECT "id", 'privacy', 'Holding page', '0.1', '2026-12-15', 'live', 'https://www.stage-struck.app/privacy', 'Placeholder: covers the launch list and the robot check only. The full notice is still to write.', 'Hub (found on the site)', strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM "DevApp" WHERE "key" = 'stagestruck' AND NOT EXISTS (SELECT 1 FROM "DevLegalDoc" d JOIN "DevApp" a ON a."id" = d."appId" WHERE a."key" = 'stagestruck');
INSERT INTO "DevLegalDoc" ("appId", "kind", "title", "version", "effectiveOn", "status", "url", "note", "addedBy", "createdAt", "updatedAt")
SELECT "id", 'terms', 'Holding page', '0.1', '2026-12-13', 'live', 'https://www.stage-struck.app/terms', 'Placeholder: "Our full terms are on their way."', 'Hub (found on the site)', strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM "DevApp" WHERE "key" = 'stagestruck' AND (SELECT COUNT(*) FROM "DevLegalDoc" d WHERE d."appId" = "DevApp"."id" AND d."kind" = 'terms') = 0;
INSERT INTO "DevLegalDoc" ("appId", "kind", "title", "version", "effectiveOn", "status", "url", "note", "addedBy", "createdAt", "updatedAt")
SELECT "id", 'dataprocessing', 'Holding page', '0.1', '2026-12-13', 'live', 'https://www.stage-struck.app/data-processing', 'Placeholder page.', 'Hub (found on the site)', strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM "DevApp" WHERE "key" = 'stagestruck' AND (SELECT COUNT(*) FROM "DevLegalDoc" d WHERE d."appId" = "DevApp"."id" AND d."kind" = 'dataprocessing') = 0;
INSERT INTO "DevLegalDoc" ("appId", "kind", "title", "version", "effectiveOn", "status", "url", "note", "addedBy", "createdAt", "updatedAt")
SELECT "id", 'privacy', NULL, '1', '2026-12-10', 'live', 'https://hub.production-solutions.group/privacy', 'The page says "Last updated 10 December 2026".', 'Hub (found on the site)', strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM "DevApp" WHERE "key" = 'psg-hub' AND (SELECT COUNT(*) FROM "DevLegalDoc" d WHERE d."appId" = "DevApp"."id" AND d."kind" = 'privacy') = 0;
INSERT INTO "DevLegalDoc" ("appId", "kind", "title", "version", "effectiveOn", "status", "url", "note", "addedBy", "createdAt", "updatedAt")
SELECT a."id", 'terms', t."title", CAST(t."version" AS TEXT), strftime('%Y-%m-%d', CASE WHEN typeof(t."publishedAt") = 'integer' THEN datetime(t."publishedAt" / 1000, 'unixepoch') ELSE t."publishedAt" END), 'live', 'https://hub.production-solutions.group/terms', 'From Admin › Terms (the version staff accept).', 'Hub (found on the site)', strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM "DevApp" a JOIN (SELECT * FROM "TermsVersion" ORDER BY "version" DESC LIMIT 1) t
WHERE a."key" = 'psg-hub' AND (SELECT COUNT(*) FROM "DevLegalDoc" d WHERE d."appId" = a."id" AND d."kind" = 'terms') = 0;
INSERT INTO "DevLegalDoc" ("appId", "kind", "title", "version", "effectiveOn", "status", "url", "note", "addedBy", "createdAt", "updatedAt")
SELECT "id", 'privacy', NULL, '1', '2026-12-15', 'live', 'https://www.stage-door.app/privacy', 'The page shows no version or date: this is the date it last changed in the app''s code. The tablet shows the same notice.', 'Hub (found on the site)', strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM "DevApp" WHERE "key" = 'stage-door' AND (SELECT COUNT(*) FROM "DevLegalDoc" d WHERE d."appId" = "DevApp"."id" AND d."kind" = 'privacy') = 0;
INSERT INTO "DevLegalDoc" ("appId", "kind", "title", "version", "effectiveOn", "status", "url", "note", "addedBy", "createdAt", "updatedAt")
SELECT "id", 'terms', 'Customer terms', '1', '2026-12-14', 'live', 'https://www.stage-door.app/terms', 'The page shows no version or date: this is the date it last changed in the app''s code. Prices come from Platform › Billing.', 'Hub (found on the site)', strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM "DevApp" WHERE "key" = 'stage-door' AND (SELECT COUNT(*) FROM "DevLegalDoc" d WHERE d."appId" = "DevApp"."id" AND d."kind" = 'terms') = 0;
