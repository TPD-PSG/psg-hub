-- Finance › Projections stage 3 (13 Dec 2026): starting balances, P&L and balance sheet settings.
ALTER TABLE "Projection" ADD COLUMN "startBalances" TEXT NOT NULL DEFAULT '{}';
ALTER TABLE "Projection" ADD COLUMN "startSource" TEXT;
ALTER TABLE "Projection" ADD COLUMN "associated" INTEGER;
ALTER TABLE "ProjectionVersion" ADD COLUMN "yearEndTyped" TEXT NOT NULL DEFAULT '{}';
ALTER TABLE "ProjectionVersion" ADD COLUMN "depYears" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ProjectionVersion" ADD COLUMN "depOpening" REAL NOT NULL DEFAULT 0;
ALTER TABLE "ProjectionVersion" ADD COLUMN "aia" BOOLEAN NOT NULL DEFAULT true;
