-- Crew and freelancers can type their own bank details (8 Dec 2026)
ALTER TABLE "SupplierBank" ADD COLUMN "byThemselves" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SupplierBank" ADD COLUMN "checkedAt" DATETIME;
ALTER TABLE "SupplierBank" ADD COLUMN "checkedById" INTEGER REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SupplierBankChange" ADD COLUMN "byName" TEXT;
