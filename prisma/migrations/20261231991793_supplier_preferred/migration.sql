-- Preferred suppliers (14 Dec 2026)
ALTER TABLE "Supplier" ADD COLUMN "preferred" BOOLEAN NOT NULL DEFAULT false;
