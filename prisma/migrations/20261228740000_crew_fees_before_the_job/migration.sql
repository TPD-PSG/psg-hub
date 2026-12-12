-- Crew job fees invoiced before the job (12 Dec 2026)
ALTER TABLE "Client" ADD COLUMN "creditTerms" TEXT NOT NULL DEFAULT 'advance';
-- Clients we already have stay invoiced after the job until Finance say otherwise; new ones pay first
UPDATE "Client" SET "creditTerms" = 'account';
ALTER TABLE "RentalHire" ADD COLUMN "feesFirst" BOOLEAN;
ALTER TABLE "FinanceFlag" ADD COLUMN "paidAt" DATETIME;
