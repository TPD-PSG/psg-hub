-- CreateTable
CREATE TABLE "HsPackVenue" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "packId" INTEGER NOT NULL,
    "tourStopId" INTEGER,
    "venueName" TEXT NOT NULL,
    "askedAt" DATETIME,
    "askedTo" TEXT,
    "receivedAt" DATETIME,
    "fileName" TEXT,
    "fileMime" TEXT,
    "fileKey" TEXT,
    "fileData" TEXT,
    "sentAt" DATETIME,
    "sentTo" TEXT,
    "sentById" INTEGER,
    "sentName" TEXT,
    "sentCounterAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "HsPackVenue_packId_fkey" FOREIGN KEY ("packId") REFERENCES "HsShowPack" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "HsPackFile" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "packId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL DEFAULT 0,
    "fileKey" TEXT,
    "data" TEXT NOT NULL DEFAULT '',
    "uploadedById" INTEGER,
    "uploadedName" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HsPackFile_packId_fkey" FOREIGN KEY ("packId") REFERENCES "HsShowPack" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "HsPackReader" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "packId" INTEGER NOT NULL,
    "userId" INTEGER,
    "crewId" INTEGER,
    "name" TEXT NOT NULL,
    "role" TEXT,
    "signedAt" DATETIME,
    "via" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HsPackReader_packId_fkey" FOREIGN KEY ("packId") REFERENCES "HsShowPack" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "HsPackVenue_packId_idx" ON "HsPackVenue"("packId");

-- CreateIndex
CREATE INDEX "HsPackFile_packId_idx" ON "HsPackFile"("packId");

-- CreateIndex
CREATE INDEX "HsPackReader_packId_idx" ON "HsPackReader"("packId");

-- CreateIndex
CREATE UNIQUE INDEX "HsPackReader_packId_userId_key" ON "HsPackReader"("packId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "HsPackReader_packId_crewId_key" ON "HsPackReader"("packId", "crewId");

