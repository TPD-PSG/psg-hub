-- CreateTable
CREATE TABLE "StorageTwsRequest" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "entityId" INTEGER NOT NULL,
    "spaceId" INTEGER,
    "wantsInside" BOOLEAN NOT NULL DEFAULT false,
    "offeredSpaceId" INTEGER,
    "startDate" DATETIME NOT NULL,
    "endDate" DATETIME NOT NULL,
    "jobId" INTEGER,
    "forWhat" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'waiting',
    "reply" TEXT,
    "bookingId" INTEGER,
    "requestedById" INTEGER,
    "decidedById" INTEGER,
    "decidedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StorageTwsRequest_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StorageTwsRequest_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "StorageSpace" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "StorageTwsRequest_offeredSpaceId_fkey" FOREIGN KEY ("offeredSpaceId") REFERENCES "StorageSpace" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "StorageTwsRequest_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "StorageTwsRequest_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "StorageBooking" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "StorageTwsRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "StorageTwsRequest_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "StorageTwsRequest_bookingId_key" ON "StorageTwsRequest"("bookingId");

-- CreateIndex
CREATE INDEX "StorageTwsRequest_entityId_status_idx" ON "StorageTwsRequest"("entityId", "status");

