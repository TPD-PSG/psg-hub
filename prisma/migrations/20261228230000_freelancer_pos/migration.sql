-- AlterTable
ALTER TABLE "PurchaseOrder" ADD COLUMN "crewId" INTEGER;
ALTER TABLE "PurchaseOrder" ADD COLUMN "crewPlanId" INTEGER;

-- CreateIndex
CREATE INDEX "PurchaseOrder_crewId_idx" ON "PurchaseOrder"("crewId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrder_crewPlanId_crewId_key" ON "PurchaseOrder"("crewPlanId", "crewId");

