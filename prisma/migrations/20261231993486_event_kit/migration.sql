-- Events stage 2.2: the power plan and accreditation on each event
ALTER TABLE "EventRecord" ADD COLUMN "powerPlan" TEXT;
ALTER TABLE "EventRecord" ADD COLUMN "passes" TEXT;
