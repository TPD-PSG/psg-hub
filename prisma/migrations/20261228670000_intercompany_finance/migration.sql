-- Inter-company charges stage 5 (11 Dec 2026): sent to finance, invoiced, net paid, late
ALTER TABLE "IcMonth" ADD COLUMN "sentAt" DATETIME;
ALTER TABLE "IcMonth" ADD COLUMN "sentBy" TEXT;
ALTER TABLE "IcMonth" ADD COLUMN "taskId" INTEGER;
ALTER TABLE "IcMonth" ADD COLUMN "psgSalesNo" TEXT;
ALTER TABLE "IcMonth" ADD COLUMN "twsPurchaseNo" TEXT;
ALTER TABLE "IcMonth" ADD COLUMN "twsSalesNo" TEXT;
ALTER TABLE "IcMonth" ADD COLUMN "psgPurchaseNo" TEXT;
ALTER TABLE "IcMonth" ADD COLUMN "contraRef" TEXT;
ALTER TABLE "IcMonth" ADD COLUMN "invoicedAt" DATETIME;
ALTER TABLE "IcMonth" ADD COLUMN "invoicedBy" TEXT;
ALTER TABLE "IcMonth" ADD COLUMN "paidAt" DATETIME;
ALTER TABLE "IcMonth" ADD COLUMN "paidBy" TEXT;
ALTER TABLE "IcMonth" ADD COLUMN "paidNote" TEXT;
ALTER TABLE "IcMonth" ADD COLUMN "lateToldAt" DATETIME;
