-- 16 Dec 2026: a stock take sent for checking
ALTER TABLE "StockTake" ADD COLUMN "sentForCheckAt" DATETIME;
ALTER TABLE "StockTake" ADD COLUMN "sentForCheckById" INTEGER;
