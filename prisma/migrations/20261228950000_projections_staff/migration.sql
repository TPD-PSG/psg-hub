-- Finance › Projections stage 4: staff plan rates and the Employment Allowance tick, per company and year
ALTER TABLE "Projection" ADD COLUMN "staffRates" TEXT NOT NULL DEFAULT '{}';
ALTER TABLE "Projection" ADD COLUMN "eaClaim" BOOLEAN NOT NULL DEFAULT true;
