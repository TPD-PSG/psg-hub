-- PSG purchase orders against a show, and Finance's send-back note (8 Dec 2026)
ALTER TABLE "PurchaseOrder" ADD COLUMN "productionId" INTEGER REFERENCES "Production" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PurchaseOrder" ADD COLUMN "sentBackNote" TEXT;
CREATE INDEX "PurchaseOrder_productionId_idx" ON "PurchaseOrder"("productionId");
