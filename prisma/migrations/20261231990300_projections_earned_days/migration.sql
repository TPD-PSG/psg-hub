-- Projections: P&L counted when earned, from days to be paid and to pay (14 Dec 2026)
ALTER TABLE "ProjectionVersion" ADD COLUMN "debtorDays" INTEGER;
ALTER TABLE "ProjectionVersion" ADD COLUMN "creditorDays" INTEGER;
