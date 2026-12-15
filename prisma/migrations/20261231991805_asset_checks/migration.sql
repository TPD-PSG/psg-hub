
-- CreateTable
CREATE TABLE "AssetTypeCheck" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "type" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT '',
    "intervalMonths" INTEGER NOT NULL
);

-- CreateTable
CREATE TABLE "AssetCheck" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "assetId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT '',
    "intervalMonths" INTEGER NOT NULL,
    "firstDue" DATETIME,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AssetCheck_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AssetCheckRecord" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "checkId" INTEGER NOT NULL,
    "doneAt" DATETIME NOT NULL,
    "passed" BOOLEAN NOT NULL,
    "doneBy" TEXT,
    "notes" TEXT,
    "nextDue" DATETIME,
    "certName" TEXT,
    "certMime" TEXT,
    "certKey" TEXT,
    "certData" TEXT,
    "byUserId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AssetCheckRecord_checkId_fkey" FOREIGN KEY ("checkId") REFERENCES "AssetCheck" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "AssetTypeCheck_type_kind_label_key" ON "AssetTypeCheck"("type", "kind", "label");

-- CreateIndex
CREATE INDEX "AssetCheck_assetId_idx" ON "AssetCheck"("assetId");

-- CreateIndex
CREATE INDEX "AssetCheckRecord_checkId_doneAt_idx" ON "AssetCheckRecord"("checkId", "doneAt");

