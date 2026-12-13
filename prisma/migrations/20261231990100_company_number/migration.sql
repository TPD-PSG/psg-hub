-- Companies House company number for clients and suppliers (13 Dec 2026), filled by the lookup or typed.
ALTER TABLE "Client" ADD COLUMN "companyNumber" TEXT;
ALTER TABLE "Supplier" ADD COLUMN "companyNumber" TEXT;
