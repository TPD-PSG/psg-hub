-- AlterTable
ALTER TABLE "MarketingSettings" ADD COLUMN "socialPilotCancelledAt" DATETIME;
ALTER TABLE "MarketingSettings" ADD COLUMN "socialPilotCancelledBy" INTEGER;
ALTER TABLE "MarketingSettings" ADD COLUMN "switchReadyAt" DATETIME;

