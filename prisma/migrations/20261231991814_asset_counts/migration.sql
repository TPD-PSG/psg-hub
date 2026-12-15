
-- CreateTable
CREATE TABLE "AssetCount" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "entityId" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'counting',
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedById" INTEGER,
    "startedByName" TEXT,
    "closedAt" DATETIME,
    "closedByName" TEXT,
    "result" TEXT
);

-- CreateTable
CREATE TABLE "AssetCountScan" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "countId" INTEGER NOT NULL,
    "assetId" INTEGER NOT NULL,
    "location" TEXT,
    "wasLocation" TEXT,
    "note" TEXT,
    "scannedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "scannedById" INTEGER,
    "scannedByName" TEXT,
    CONSTRAINT "AssetCountScan_countId_fkey" FOREIGN KEY ("countId") REFERENCES "AssetCount" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AssetCountScan_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "AssetCount_status_idx" ON "AssetCount"("status");

-- CreateIndex
CREATE UNIQUE INDEX "AssetCountScan_countId_assetId_key" ON "AssetCountScan"("countId", "assetId");

