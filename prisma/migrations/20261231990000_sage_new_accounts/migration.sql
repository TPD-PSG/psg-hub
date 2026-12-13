-- New clients and suppliers set up in Sage from the Hub's export (13 Dec 2026).
-- sageNew: the code was chosen in the Hub for an account Sage doesn't have yet (goes in the next export's
-- new-accounts file). sageSetupId: the export that set it up. tws… are the same for TWS's own Sage.
ALTER TABLE "Client" ADD COLUMN "sageNew" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Client" ADD COLUMN "sageSetupId" INTEGER;
ALTER TABLE "Client" ADD COLUMN "twsSageNew" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Client" ADD COLUMN "twsSageSetupId" INTEGER;
ALTER TABLE "Supplier" ADD COLUMN "sageNew" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Supplier" ADD COLUMN "sageSetupId" INTEGER;
ALTER TABLE "Supplier" ADD COLUMN "twsSageNew" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Supplier" ADD COLUMN "twsSageSetupId" INTEGER;
ALTER TABLE "SageExport" ADD COLUMN "customersCsv" TEXT;
ALTER TABLE "SageExport" ADD COLUMN "suppliersCsv" TEXT;
