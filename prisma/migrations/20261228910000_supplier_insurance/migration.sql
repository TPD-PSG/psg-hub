-- Supplier insurance (12 Dec 2026): Stage Door warns when a contractor's has run out
ALTER TABLE "Supplier" ADD COLUMN "insuranceProvider" TEXT;
ALTER TABLE "Supplier" ADD COLUMN "insurancePolicyNo" TEXT;
ALTER TABLE "Supplier" ADD COLUMN "insuranceCover" TEXT;
ALTER TABLE "Supplier" ADD COLUMN "insuranceExpiry" DATETIME;
