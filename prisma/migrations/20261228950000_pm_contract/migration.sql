-- The production's PM contract (12 Dec 2026): kept with the fee, Finance and staff with the budget only
-- (not in the production's documents, which clients and freelancers can open). Read by AI into the fee.
ALTER TABLE "Production" ADD COLUMN "pmContractName" TEXT;
ALTER TABLE "Production" ADD COLUMN "pmContractMime" TEXT;
ALTER TABLE "Production" ADD COLUMN "pmContractKey" TEXT;
ALTER TABLE "Production" ADD COLUMN "pmContractData" TEXT;
ALTER TABLE "Production" ADD COLUMN "pmContractAt" DATETIME;
