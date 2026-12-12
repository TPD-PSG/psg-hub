-- Write-offs and refunds (13 Dec 2026): what kind of money each invoice payment is, and written-off invoices
ALTER TABLE "CompanyInvoice" ADD COLUMN "writtenOffAt" DATETIME;
ALTER TABLE "InvoicePayment" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'payment';
ALTER TABLE "InvoicePayment" ADD COLUMN "vatRelief" BOOLEAN NOT NULL DEFAULT false;
