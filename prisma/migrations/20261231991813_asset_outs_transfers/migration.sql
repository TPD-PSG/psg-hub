
-- CreateTable
CREATE TABLE "AssetOut" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "assetId" INTEGER NOT NULL,
    "productionId" INTEGER,
    "site" TEXT,
    "outAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "outById" INTEGER,
    "outByName" TEXT,
    "dueBack" DATETIME,
    "backAt" DATETIME,
    "backById" INTEGER,
    "backByName" TEXT,
    "backNotes" TEXT,
    CONSTRAINT "AssetOut_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AssetOut_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AssetTransfer" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "direction" TEXT NOT NULL,
    "assetId" INTEGER,
    "unitId" INTEGER,
    "productId" INTEGER,
    "entityId" INTEGER,
    "type" TEXT,
    "label" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "requestedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "requestedById" INTEGER,
    "requestedByName" TEXT,
    "decidedAt" DATETIME,
    "decidedById" INTEGER,
    "decidedByName" TEXT,
    "decisionNote" TEXT,
    "financeNeeded" BOOLEAN NOT NULL DEFAULT false,
    "financeDoneAt" DATETIME,
    "financeDoneBy" TEXT
);

-- CreateIndex
CREATE INDEX "AssetOut_assetId_idx" ON "AssetOut"("assetId");

-- CreateIndex
CREATE INDEX "AssetOut_productionId_idx" ON "AssetOut"("productionId");

-- CreateIndex
CREATE INDEX "AssetOut_backAt_idx" ON "AssetOut"("backAt");

-- CreateIndex
CREATE INDEX "AssetTransfer_status_idx" ON "AssetTransfer"("status");

