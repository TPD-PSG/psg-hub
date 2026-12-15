
-- CreateTable
CREATE TABLE "AssetDraft" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "invoiceId" INTEGER NOT NULL,
    "lineId" INTEGER NOT NULL DEFAULT 0,
    "entityId" INTEGER NOT NULL,
    "supplierId" INTEGER,
    "supplierName" TEXT,
    "invoiceRef" TEXT,
    "description" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "cost" REAL,
    "boughtAt" DATETIME,
    "nominalCode" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "assetIds" TEXT,
    "decidedAt" DATETIME,
    "decidedByName" TEXT,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "AssetDraft_status_idx" ON "AssetDraft"("status");

-- CreateIndex
CREATE UNIQUE INDEX "AssetDraft_invoiceId_lineId_key" ON "AssetDraft"("invoiceId", "lineId");

