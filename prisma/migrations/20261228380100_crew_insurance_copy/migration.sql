-- Crew insurance: a copy of the certificate, added by them or the office (8 Dec 2026)
ALTER TABLE "Crew" ADD COLUMN "insuranceFileName" TEXT;
ALTER TABLE "Crew" ADD COLUMN "insuranceMime" TEXT;
ALTER TABLE "Crew" ADD COLUMN "insuranceFileKey" TEXT;
ALTER TABLE "Crew" ADD COLUMN "insuranceData" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Crew" ADD COLUMN "insuranceAddedAt" DATETIME;
ALTER TABLE "Crew" ADD COLUMN "insuranceByThemselves" BOOLEAN NOT NULL DEFAULT false;
