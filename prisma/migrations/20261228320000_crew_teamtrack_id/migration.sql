-- AlterTable
ALTER TABLE "Crew" ADD COLUMN "teamtrackId" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "Crew_teamtrackId_key" ON "Crew"("teamtrackId");

