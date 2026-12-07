-- AlterTable
ALTER TABLE "StockItem" ADD COLUMN "code" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "StockItem_entityId_code_key" ON "StockItem"("entityId", "code");


-- Items that came from Flex keep their Flex number as their code
UPDATE "StockItem" SET "code" = "flexCode" WHERE "flexCode" IS NOT NULL AND "code" IS NULL;
