-- 19 Dec 2026: Events stage 1.3, the event management fee (set fee in payments, or a weekly fee)
ALTER TABLE "FeeStage" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'pm';
ALTER TABLE "EventRecord" ADD COLUMN "feeType" TEXT;
ALTER TABLE "EventRecord" ADD COLUMN "fee" REAL;
ALTER TABLE "EventRecord" ADD COLUMN "feeWeekly" REAL;
ALTER TABLE "EventRecord" ADD COLUMN "feeEvery" INTEGER;
ALTER TABLE "EventRecord" ADD COLUMN "feeInAdvance" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "EventRecord" ADD COLUMN "feeFrom" DATETIME;
ALTER TABLE "EventRecord" ADD COLUMN "feeTo" DATETIME;
