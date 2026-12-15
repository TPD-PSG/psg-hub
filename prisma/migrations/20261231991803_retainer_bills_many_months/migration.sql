-- DropIndex
DROP INDEX "RetainerBill_invoiceId_key";

-- CreateIndex
CREATE INDEX "RetainerBill_invoiceId_idx" ON "RetainerBill"("invoiceId");

