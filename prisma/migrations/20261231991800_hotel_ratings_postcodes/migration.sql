-- Hotel ratings and postcode locations (14 Dec 2026)
-- AlterTable
ALTER TABLE "Hotel" ADD COLUMN "stars" INTEGER;
ALTER TABLE "Hotel" ADD COLUMN "teamNote" TEXT;
ALTER TABLE "Hotel" ADD COLUMN "teamRating" INTEGER;

-- CreateTable
CREATE TABLE "PostcodeGeo" (
    "postcode" TEXT NOT NULL PRIMARY KEY,
    "lat" REAL,
    "lng" REAL,
    "found" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" DATETIME NOT NULL
);

