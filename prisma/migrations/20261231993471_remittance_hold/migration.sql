-- 18 Dec 2026 (Toby): remittances go by themselves at 9am on the pay day once the Wise file is made (the
-- Hub marks the run paid). Finance can hold them (a Wise payment failed): remitHeldAt, and who held them.
ALTER TABLE "PaymentRun" ADD COLUMN "remitHeldAt" DATETIME;
ALTER TABLE "PaymentRun" ADD COLUMN "remitHeldById" INTEGER;
