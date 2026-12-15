
-- CreateTable
CREATE TABLE "Software" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "vendor" TEXT,
    "entityId" INTEGER,
    "supplierId" INTEGER,
    "cost" REAL,
    "period" TEXT NOT NULL DEFAULT 'month',
    "renewsOn" DATETIME,
    "ownerId" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'keep',
    "cancelAfter" TEXT,
    "url" TEXT,
    "notes" TEXT,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "SoftwareSeat" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "softwareId" INTEGER NOT NULL,
    "userId" INTEGER,
    "personName" TEXT NOT NULL,
    "addedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" DATETIME,
    CONSTRAINT "SoftwareSeat_softwareId_fkey" FOREIGN KEY ("softwareId") REFERENCES "Software" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "Software_renewsOn_idx" ON "Software"("renewsOn");

-- CreateIndex
CREATE INDEX "SoftwareSeat_softwareId_removedAt_idx" ON "SoftwareSeat"("softwareId", "removedAt");

-- CreateIndex
CREATE INDEX "SoftwareSeat_userId_removedAt_idx" ON "SoftwareSeat"("userId", "removedAt");

