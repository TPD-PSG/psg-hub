-- Finance › Projections stage 2 (13 Dec 2026): opening cash, VAT owed at the start, worked-out VAT, VAT quarters.
ALTER TABLE "Projection" ADD COLUMN "vatStagger" INTEGER NOT NULL DEFAULT 3;
ALTER TABLE "ProjectionVersion" ADD COLUMN "openingBalance" REAL NOT NULL DEFAULT 0;
ALTER TABLE "ProjectionVersion" ADD COLUMN "openingVat" REAL NOT NULL DEFAULT 0;
ALTER TABLE "ProjectionVersion" ADD COLUMN "vatWorked" BOOLEAN NOT NULL DEFAULT true;
