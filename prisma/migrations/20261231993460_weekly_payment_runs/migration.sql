-- 18 Dec 2026 (Toby): a payment run for each bank account (PSG, TWS) every Friday, made and filled by the Hub:
-- invoices in by Wednesday 12:00 go on that Friday's run; Finance approves it rather than making it
ALTER TABLE "PaymentRun" ADD COLUMN "standing" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "PaymentRun" ADD COLUMN "cutoffAt" DATETIME;
ALTER TABLE "PaymentRun" ADD COLUMN "leftOut" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "PaymentRun" ADD COLUMN "askedAt" DATETIME;
