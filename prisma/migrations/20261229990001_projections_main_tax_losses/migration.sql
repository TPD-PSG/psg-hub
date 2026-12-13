-- Finance › Projections (13 Dec 2026): main version, automatic corporation tax payment, losses brought
-- forward, the weekly alert's level, and inter-company lines
ALTER TABLE "Projection" ADD COLUMN "mainVersionId" INTEGER;
ALTER TABLE "Projection" ADD COLUMN "ctAuto" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Projection" ADD COLUMN "lossesBrought" REAL NOT NULL DEFAULT 0;
ALTER TABLE "Projection" ADD COLUMN "alertDrift" REAL NOT NULL DEFAULT 10000;
ALTER TABLE "ProjectionLine" ADD COLUMN "otherEntityId" INTEGER;
