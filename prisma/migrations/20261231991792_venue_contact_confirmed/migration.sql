-- Venue contacts: last confirmed (14 Dec 2026)
ALTER TABLE "VenueContact" ADD COLUMN "confirmedAt" DATETIME;
ALTER TABLE "VenueContact" ADD COLUMN "confirmedByName" TEXT;
