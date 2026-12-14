-- Map positions anywhere in the world (14 Dec 2026)
-- AlterTable
ALTER TABLE "Hotel" ADD COLUMN "geoCheckedAt" DATETIME;
ALTER TABLE "Hotel" ADD COLUMN "lat" REAL;
ALTER TABLE "Hotel" ADD COLUMN "lng" REAL;

-- AlterTable
ALTER TABLE "Venue" ADD COLUMN "geoCheckedAt" DATETIME;
ALTER TABLE "Venue" ADD COLUMN "lat" REAL;
ALTER TABLE "Venue" ADD COLUMN "lng" REAL;

-- AlterTable
ALTER TABLE "Supplier" ADD COLUMN "geoCheckedAt" DATETIME;
ALTER TABLE "Supplier" ADD COLUMN "lat" REAL;
ALTER TABLE "Supplier" ADD COLUMN "lng" REAL;

