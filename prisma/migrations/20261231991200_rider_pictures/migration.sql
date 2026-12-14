-- Production riders (14 Dec 2026): pictures under a rider's sections, e.g. the sound mix position drawing.
CREATE TABLE "RiderPicture" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "riderId" INTEGER NOT NULL,
    "sectionId" TEXT NOT NULL,
    "caption" TEXT NOT NULL DEFAULT '',
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "fileKey" TEXT,
    "data" TEXT NOT NULL DEFAULT '',
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RiderPicture_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "ProductionRider" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "RiderPicture_riderId_sectionId_idx" ON "RiderPicture"("riderId", "sectionId");
