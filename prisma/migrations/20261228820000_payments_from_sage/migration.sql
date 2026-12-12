-- Payments read in from a Sage 50 report (13 Dec 2026)
ALTER TABLE "InvoicePayment" ADD COLUMN "fromSage" BOOLEAN NOT NULL DEFAULT false;
