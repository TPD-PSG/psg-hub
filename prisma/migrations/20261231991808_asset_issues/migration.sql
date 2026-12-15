
-- CreateTable
CREATE TABLE "AssetPolicy" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "version" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "publishedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedById" INTEGER,
    "publishedByName" TEXT
);

-- CreateTable
CREATE TABLE "AssetIssue" (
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
    CONSTRAINT "AssetIssue_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AssetIssue_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "AssetPolicy" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "AssetPolicy_version_key" ON "AssetPolicy"("version");

-- CreateIndex
CREATE INDEX "AssetIssue_assetId_returnedAt_idx" ON "AssetIssue"("assetId", "returnedAt");

-- CreateIndex
CREATE INDEX "AssetIssue_userId_returnedAt_idx" ON "AssetIssue"("userId", "returnedAt");

