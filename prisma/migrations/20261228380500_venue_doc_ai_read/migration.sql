-- AlterTable
ALTER TABLE "Venue" ADD COLUMN "aiFieldSources" TEXT;

-- AlterTable
ALTER TABLE "VenueDocument" ADD COLUMN "aiReadModified" DATETIME;
ALTER TABLE "VenueDocument" ADD COLUMN "aiReadAt" DATETIME;
ALTER TABLE "VenueDocument" ADD COLUMN "aiResult" TEXT;
ALTER TABLE "VenueDocument" ADD COLUMN "aiError" TEXT;
