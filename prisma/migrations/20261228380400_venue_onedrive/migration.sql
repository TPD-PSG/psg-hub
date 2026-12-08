-- Venue documents from the SharePoint venue library, OneDrive → Hub only (8 Dec 2026)
ALTER TABLE "Venue" ADD COLUMN "oneDriveItemId" TEXT;
ALTER TABLE "Venue" ADD COLUMN "oneDriveDriveId" TEXT;
ALTER TABLE "Venue" ADD COLUMN "oneDrivePath" TEXT;
ALTER TABLE "Venue" ADD COLUMN "oneDriveUrl" TEXT;
ALTER TABLE "Venue" ADD COLUMN "oneDriveSyncedAt" DATETIME;
ALTER TABLE "Venue" ADD COLUMN "oneDriveError" TEXT;
ALTER TABLE "Venue" ADD COLUMN "oneDriveLinkedById" INTEGER;
ALTER TABLE "VenueDocument" ADD COLUMN "sourceItemId" TEXT;
ALTER TABLE "VenueDocument" ADD COLUMN "sourceModified" DATETIME;
ALTER TABLE "VenueDocument" ADD COLUMN "sourceFolder" TEXT;
ALTER TABLE "VenueDocument" ADD COLUMN "sourceUrl" TEXT;
CREATE INDEX "VenueDocument_venueId_sourceItemId_idx" ON "VenueDocument"("venueId", "sourceItemId");
CREATE TABLE "VenueFolder" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "itemId" TEXT NOT NULL,
    "driveId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "depth" INTEGER NOT NULL,
    "webUrl" TEXT,
    "seenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "VenueFolder_itemId_key" ON "VenueFolder"("itemId");
CREATE INDEX "VenueFolder_name_idx" ON "VenueFolder"("name");
