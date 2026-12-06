
-- CreateTable
CREATE TABLE "MarketingAsset" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "title" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'photo',
    "brandId" INTEGER,
    "productionId" INTEGER,
    "rights" TEXT NOT NULL DEFAULT 'cleared',
    "rightsNote" TEXT,
    "needsCredit" BOOLEAN NOT NULL DEFAULT false,
    "creditLine" TEXT,
    "tags" TEXT,
    "fileName" TEXT NOT NULL,
    "fileMime" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "fileKey" TEXT,
    "fileData" TEXT,
    "uploadedById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MarketingAsset_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "MarketingBrand" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "MarketingAsset_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "MarketingAsset_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MarketingPostAsset" (
    "postId" INTEGER NOT NULL,
    "assetId" INTEGER NOT NULL,

    PRIMARY KEY ("postId", "assetId"),
    CONSTRAINT "MarketingPostAsset_postId_fkey" FOREIGN KEY ("postId") REFERENCES "MarketingPost" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MarketingPostAsset_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "MarketingAsset" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MarketingRightsRequest" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "productionId" INTEGER NOT NULL,
    "toName" TEXT,
    "toEmail" TEXT NOT NULL,
    "sentAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSentAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reminders" INTEGER NOT NULL DEFAULT 0,
    "outcome" TEXT NOT NULL DEFAULT 'waiting',
    "sentById" INTEGER,
    CONSTRAINT "MarketingRightsRequest_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MarketingRightsRequest_sentById_fkey" FOREIGN KEY ("sentById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Production" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "marketingSignedOffAt" DATETIME,
    "marketingSignedOffById" INTEGER,
    "name" TEXT NOT NULL,
    "logoUrl" TEXT,
    "type" TEXT NOT NULL,
    "venue" TEXT,
    "venueId" INTEGER,
    "isTour" BOOLEAN NOT NULL DEFAULT false,
    "startDate" DATETIME,
    "endDate" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'planning',
    "announcementStatus" TEXT NOT NULL DEFAULT 'not_announced',
    "internalStatus" TEXT NOT NULL DEFAULT 'pencil',
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "archivedAt" DATETIME,
    "productionManager" TEXT,
    "color" TEXT,
    "notes" TEXT,
    "contactSections" TEXT,
    "reportEmail" TEXT,
    "sharepointUrl" TEXT,
    "haulageBudgetLineId" INTEGER,
    "budgetAlertLevel" INTEGER NOT NULL DEFAULT 0,
    "advancingStatus" TEXT NOT NULL DEFAULT 'triage',
    "contraEstimate" REAL,
    "contraActual" REAL,
    "bdClientId" INTEGER,
    "entityId" INTEGER,
    "pmFee" REAL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "toolboxToken" TEXT,
    "hsReportToken" TEXT,
    CONSTRAINT "Production_marketingSignedOffById_fkey" FOREIGN KEY ("marketingSignedOffById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Production_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Production_bdClientId_fkey" FOREIGN KEY ("bdClientId") REFERENCES "Client" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Production_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Production" ("advancingStatus", "announcementStatus", "archived", "archivedAt", "bdClientId", "budgetAlertLevel", "color", "contactSections", "contraActual", "contraEstimate", "createdAt", "endDate", "entityId", "haulageBudgetLineId", "hsReportToken", "id", "internalStatus", "isTour", "logoUrl", "name", "notes", "pmFee", "productionManager", "reportEmail", "sharepointUrl", "startDate", "status", "toolboxToken", "type", "updatedAt", "venue", "venueId") SELECT "advancingStatus", "announcementStatus", "archived", "archivedAt", "bdClientId", "budgetAlertLevel", "color", "contactSections", "contraActual", "contraEstimate", "createdAt", "endDate", "entityId", "haulageBudgetLineId", "hsReportToken", "id", "internalStatus", "isTour", "logoUrl", "name", "notes", "pmFee", "productionManager", "reportEmail", "sharepointUrl", "startDate", "status", "toolboxToken", "type", "updatedAt", "venue", "venueId" FROM "Production";
DROP TABLE "Production";
ALTER TABLE "new_Production" RENAME TO "Production";
CREATE UNIQUE INDEX "Production_toolboxToken_key" ON "Production"("toolboxToken");
CREATE UNIQUE INDEX "Production_hsReportToken_key" ON "Production"("hsReportToken");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "MarketingAsset_productionId_idx" ON "MarketingAsset"("productionId");

