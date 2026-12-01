-- CreateTable
CREATE TABLE "DeliveryCrew" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "jobId" INTEGER NOT NULL,
    "profileId" INTEGER,
    "name" TEXT NOT NULL,
    "role" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "callAt" DATETIME,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DeliveryCrew_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DeliveryCrew_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "StaffProfile" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DeliveryTrailer" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "jobId" INTEGER NOT NULL,
    "trailer" TEXT NOT NULL,
    "haulier" TEXT,
    "haulierPhone" TEXT,
    "driverName" TEXT,
    "driverPhone" TEXT,
    "vehicleReg" TEXT,
    "arriveAt" DATETIME,
    "departAt" DATETIME,
    "deliverAt" DATETIME,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DeliveryTrailer_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "DeliveryCrew_jobId_idx" ON "DeliveryCrew"("jobId");

-- CreateIndex
CREATE INDEX "DeliveryTrailer_jobId_idx" ON "DeliveryTrailer"("jobId");

