
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Asset" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "number" TEXT NOT NULL,
    "entityId" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "make" TEXT,
    "model" TEXT,
    "serial" TEXT,
    "supplierId" INTEGER,
    "supplierName" TEXT,
    "boughtAt" DATETIME,
    "cost" REAL,
    "warrantyEnd" DATETIME,
    "sageRef" TEXT,
    "bookValue" REAL,
    "bookValueAt" DATETIME,
    "replacementValue" REAL,
    "location" TEXT,
    "status" TEXT NOT NULL DEFAULT 'in_use',
    "nightRunRef" TEXT,
    "notes" TEXT,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "machineId" INTEGER,
    CONSTRAINT "Asset_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Asset_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Asset_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "Machine" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Asset" ("bookValue", "bookValueAt", "boughtAt", "cost", "createdAt", "createdById", "entityId", "id", "location", "make", "model", "name", "nightRunRef", "notes", "number", "replacementValue", "sageRef", "serial", "status", "supplierId", "supplierName", "type", "updatedAt", "warrantyEnd") SELECT "bookValue", "bookValueAt", "boughtAt", "cost", "createdAt", "createdById", "entityId", "id", "location", "make", "model", "name", "nightRunRef", "notes", "number", "replacementValue", "sageRef", "serial", "status", "supplierId", "supplierName", "type", "updatedAt", "warrantyEnd" FROM "Asset";
DROP TABLE "Asset";
ALTER TABLE "new_Asset" RENAME TO "Asset";
CREATE UNIQUE INDEX "Asset_number_key" ON "Asset"("number");
CREATE UNIQUE INDEX "Asset_machineId_key" ON "Asset"("machineId");
CREATE INDEX "Asset_entityId_status_idx" ON "Asset"("entityId", "status");
CREATE INDEX "Asset_type_idx" ON "Asset"("type");
CREATE TABLE "new_AssetIssue" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "assetId" INTEGER NOT NULL,
    "userId" INTEGER,
    "personName" TEXT NOT NULL,
    "issuedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "issuedById" INTEGER,
    "issuedByName" TEXT,
    "dueBack" DATETIME,
    "notes" TEXT,
    "signature" TEXT,
    "signedAt" DATETIME,
    "policyId" INTEGER,
    "returnedAt" DATETIME,
    "returnedById" INTEGER,
    "returnedByName" TEXT,
    "returnCondition" TEXT,
    "returnNotes" TEXT,
    "cage" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "AssetIssue_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AssetIssue_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "AssetPolicy" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_AssetIssue" ("assetId", "dueBack", "id", "issuedAt", "issuedById", "issuedByName", "notes", "personName", "policyId", "returnCondition", "returnNotes", "returnedAt", "returnedById", "returnedByName", "signature", "signedAt", "userId") SELECT "assetId", "dueBack", "id", "issuedAt", "issuedById", "issuedByName", "notes", "personName", "policyId", "returnCondition", "returnNotes", "returnedAt", "returnedById", "returnedByName", "signature", "signedAt", "userId" FROM "AssetIssue";
DROP TABLE "AssetIssue";
ALTER TABLE "new_AssetIssue" RENAME TO "AssetIssue";
CREATE INDEX "AssetIssue_assetId_returnedAt_idx" ON "AssetIssue"("assetId", "returnedAt");
CREATE INDEX "AssetIssue_userId_returnedAt_idx" ON "AssetIssue"("userId", "returnedAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

