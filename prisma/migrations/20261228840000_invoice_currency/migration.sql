-- Invoices in another currency (13 Dec 2026)
ALTER TABLE "CompanyInvoice" ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'GBP';
ALTER TABLE "CompanyInvoice" ADD COLUMN "exchangeRate" REAL;
