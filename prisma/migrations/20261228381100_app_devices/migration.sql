-- PSG Hub and TWS Hub phone apps, stage 1 (9 Dec 2026)
CREATE TABLE "AppDevice" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "app" TEXT NOT NULL DEFAULT 'psg',
    "name" TEXT,
    "platform" TEXT,
    "pushToken" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" DATETIME,
    CONSTRAINT "AppDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AppDevice_tokenHash_key" ON "AppDevice"("tokenHash");
CREATE INDEX "AppDevice_userId_idx" ON "AppDevice"("userId");
CREATE INDEX "AppDevice_pushToken_idx" ON "AppDevice"("pushToken");

CREATE TABLE "AppSignInCode" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "email" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "usedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "AppSignInCode_email_idx" ON "AppSignInCode"("email");

CREATE TABLE "AppRequest" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "deviceId" INTEGER NOT NULL,
    "key" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "status" INTEGER NOT NULL DEFAULT 0,
    "response" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AppRequest_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "AppDevice" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AppRequest_deviceId_key_key" ON "AppRequest"("deviceId", "key");
