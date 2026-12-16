-- CreateTable
CREATE TABLE "DevMcpClient" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "clientId" TEXT NOT NULL,
    "name" TEXT,
    "redirectUris" TEXT NOT NULL,
    "ip" TEXT,
    "lastUsedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "DevMcpCode" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "codeHash" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "redirectUri" TEXT NOT NULL,
    "codeChallenge" TEXT NOT NULL,
    "resource" TEXT,
    "expiresAt" DATETIME NOT NULL,
    "usedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "DevMcpToken" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "clientId" TEXT NOT NULL,
    "clientName" TEXT,
    "userId" INTEGER NOT NULL,
    "accessHash" TEXT NOT NULL,
    "accessExpires" DATETIME NOT NULL,
    "refreshHash" TEXT NOT NULL,
    "refreshExpires" DATETIME NOT NULL,
    "lastUsedAt" DATETIME,
    "calls" INTEGER NOT NULL DEFAULT 0,
    "revokedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "DevMcpClient_clientId_key" ON "DevMcpClient"("clientId");

-- CreateIndex
CREATE INDEX "DevMcpClient_createdAt_idx" ON "DevMcpClient"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DevMcpCode_codeHash_key" ON "DevMcpCode"("codeHash");

-- CreateIndex
CREATE UNIQUE INDEX "DevMcpToken_accessHash_key" ON "DevMcpToken"("accessHash");

-- CreateIndex
CREATE UNIQUE INDEX "DevMcpToken_refreshHash_key" ON "DevMcpToken"("refreshHash");

-- CreateIndex
CREATE INDEX "DevMcpToken_userId_idx" ON "DevMcpToken"("userId");

