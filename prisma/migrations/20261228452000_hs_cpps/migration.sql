-- CreateTable
CREATE TABLE "HsCpp" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "packId" INTEGER NOT NULL,
    "tourStopId" INTEGER,
    "venueName" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "data" TEXT NOT NULL DEFAULT '{}',
    "clientRepName" TEXT,
    "clientRepContact" TEXT,
    "clientById" INTEGER,
    "clientName" TEXT,
    "clientSignature" TEXT,
    "clientAt" DATETIME,
    "reviewedById" INTEGER,
    "reviewedName" TEXT,
    "reviewedAt" DATETIME,
    "reviewNote" TEXT,
    "counterById" INTEGER,
    "counterName" TEXT,
    "counterSignature" TEXT,
    "counterAt" DATETIME,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "HsCpp_packId_fkey" FOREIGN KEY ("packId") REFERENCES "HsShowPack" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "HsCpp_packId_idx" ON "HsCpp"("packId");

