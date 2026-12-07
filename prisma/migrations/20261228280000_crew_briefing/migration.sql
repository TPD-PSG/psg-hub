-- AlterTable
ALTER TABLE "CrewClock" ADD COLUMN "briefingAt" DATETIME;
ALTER TABLE "CrewClock" ADD COLUMN "briefingName" TEXT;
ALTER TABLE "CrewClock" ADD COLUMN "briefingText" TEXT;

-- AlterTable
ALTER TABLE "CrewPlan" ADD COLUMN "briefing" TEXT;

