-- AlterTable
ALTER TABLE "DevApp" ADD COLUMN "hosting" TEXT;
ALTER TABLE "DevApp" ADD COLUMN "payments" TEXT;
ALTER TABLE "DevApp" ADD COLUMN "revenueSage" REAL;
ALTER TABLE "DevApp" ADD COLUMN "revenueSageMonth" TEXT;

-- CreateTable
CREATE TABLE "DevLaunchItem" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "appId" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "note" TEXT,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "doneAt" DATETIME,
    "doneBy" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DevLaunchItem_appId_fkey" FOREIGN KEY ("appId") REFERENCES "DevApp" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DevAppCost" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "appId" INTEGER NOT NULL,
    "softwareId" INTEGER NOT NULL,
    "sharePct" REAL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DevAppCost_appId_fkey" FOREIGN KEY ("appId") REFERENCES "DevApp" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DevDomain" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "appId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "registrar" TEXT,
    "renewsOn" TEXT,
    "autoRenew" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DevDomain_appId_fkey" FOREIGN KEY ("appId") REFERENCES "DevApp" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "DevLaunchItem_appId_sortOrder_idx" ON "DevLaunchItem"("appId", "sortOrder");

-- CreateIndex
CREATE INDEX "DevAppCost_softwareId_idx" ON "DevAppCost"("softwareId");

-- CreateIndex
CREATE UNIQUE INDEX "DevAppCost_appId_softwareId_key" ON "DevAppCost"("appId", "softwareId");

-- CreateIndex
CREATE UNIQUE INDEX "DevDomain_name_key" ON "DevDomain"("name");

-- CreateIndex
CREATE INDEX "DevDomain_appId_idx" ON "DevDomain"("appId");


-- Data (stage 6): where the running apps are hosted and how they take money, where known
UPDATE "DevApp" SET "hosting" = 'Railway (EU West, Amsterdam)' WHERE "key" IN ('psg-hub', 'stage-door') AND "hosting" IS NULL;
UPDATE "DevApp" SET "hosting" = 'DigitalOcean App Platform' WHERE "key" IN ('nightrun', 'stagecycle') AND "hosting" IS NULL;
UPDATE "DevApp" SET "payments" = 'Square' WHERE "key" IN ('x-over', 'stage-door', 'stagecycle', 'nightrun') AND "payments" IS NULL;
-- Link the hosting subscriptions already in Software & subscriptions to their apps
INSERT INTO "DevAppCost" ("appId", "softwareId")
  SELECT a."id", s."id" FROM "DevApp" a, "Software" s
  WHERE a."key" = 'psg-hub' AND s."name" = 'Hub hosting (Railway)'
    AND NOT EXISTS (SELECT 1 FROM "DevAppCost" c WHERE c."appId" = a."id" AND c."softwareId" = s."id");
INSERT INTO "DevAppCost" ("appId", "softwareId")
  SELECT a."id", s."id" FROM "DevApp" a, "Software" s
  WHERE a."key" IN ('nightrun', 'stagecycle') AND s."name" = 'DigitalOcean (Night Run, Stagecycle)'
    AND NOT EXISTS (SELECT 1 FROM "DevAppCost" c WHERE c."appId" = a."id" AND c."softwareId" = s."id");
