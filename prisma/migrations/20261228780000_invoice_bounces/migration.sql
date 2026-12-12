-- Invoice emails (12 Dec 2026): who was copied in, and bounces found in finance@'s inbox
ALTER TABLE "CompanyInvoice" ADD COLUMN "sentCc" TEXT;
ALTER TABLE "CompanyInvoice" ADD COLUMN "bouncedAt" DATETIME;
ALTER TABLE "CompanyInvoice" ADD COLUMN "bounceNote" TEXT;
