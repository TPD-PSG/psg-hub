-- CR- job numbers (8 Dec 2026): a crew booking with no show, hire or build gets its own number
ALTER TABLE "CrewPlan" ADD COLUMN "number" TEXT;
CREATE UNIQUE INDEX "CrewPlan_number_key" ON "CrewPlan"("number");
