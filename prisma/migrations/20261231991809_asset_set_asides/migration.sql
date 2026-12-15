
-- CreateTable
CREATE TABLE "AssetSetAside" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "assetId" INTEGER NOT NULL,
    "applicantId" INTEGER,
    "personName" TEXT NOT NULL,
    "startDate" DATETIME,
    "setById" INTEGER,
    "setByName" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AssetSetAside_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "AssetSetAside_assetId_key" ON "AssetSetAside"("assetId");

-- CreateIndex
CREATE INDEX "AssetSetAside_applicantId_idx" ON "AssetSetAside"("applicantId");

