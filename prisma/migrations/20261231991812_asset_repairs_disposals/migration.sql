
-- CreateTable
CREATE TABLE "AssetRepair" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "assetId" INTEGER NOT NULL,
    "fault" TEXT NOT NULL,
    "reportedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reportedById" INTEGER,
    "reportedByName" TEXT,
    "underWarranty" BOOLEAN NOT NULL DEFAULT false,
    "warrantyClaim" BOOLEAN NOT NULL DEFAULT false,
    "fixer" TEXT,
    "cost" REAL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "closedAt" DATETIME,
    "notes" TEXT,
    "wasStatus" TEXT,
    CONSTRAINT "AssetRepair_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AssetDisposal" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "assetId" INTEGER NOT NULL,
    "method" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "saleValue" REAL,
    "recycler" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "requestedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "requestedById" INTEGER,
    "requestedByName" TEXT,
    "decidedAt" DATETIME,
    "decidedById" INTEGER,
    "decidedByName" TEXT,
    "decisionNote" TEXT,
    "wipeName" TEXT,
    "wipeMime" TEXT,
    "wipeKey" TEXT,
    "wipeData" TEXT,
    "wipeAt" DATETIME,
    "sageClosedAt" DATETIME,
    "sageClosedBy" TEXT,
    "wasStatus" TEXT,
    CONSTRAINT "AssetDisposal_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AssetLoss" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "assetId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "happenedAt" DATETIME NOT NULL,
    "place" TEXT,
    "details" TEXT NOT NULL,
    "personalData" BOOLEAN NOT NULL DEFAULT false,
    "reportedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reportedById" INTEGER,
    "reportedByName" TEXT,
    "lockedAt" DATETIME,
    "accessCutAt" DATETIME,
    "breach" TEXT,
    "breachAt" DATETIME,
    "breachByName" TEXT,
    "breachNote" TEXT,
    "policeRef" TEXT,
    "insuranceRef" TEXT,
    "foundAt" DATETIME,
    "closedAt" DATETIME,
    "wasStatus" TEXT,
    CONSTRAINT "AssetLoss_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "AssetRepair_assetId_idx" ON "AssetRepair"("assetId");

-- CreateIndex
CREATE INDEX "AssetDisposal_assetId_idx" ON "AssetDisposal"("assetId");

-- CreateIndex
CREATE INDEX "AssetDisposal_status_idx" ON "AssetDisposal"("status");

-- CreateIndex
CREATE INDEX "AssetLoss_assetId_idx" ON "AssetLoss"("assetId");

