-- AlterTable
ALTER TABLE "StockItem" ADD COLUMN "flexCode" TEXT;

-- CreateIndex
CREATE INDEX "StockItem_entityId_flexCode_idx" ON "StockItem"("entityId", "flexCode");

