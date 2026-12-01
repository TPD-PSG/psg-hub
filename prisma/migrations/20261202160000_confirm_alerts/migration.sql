-- "Build confirmed" emails (2 Dec 2026): who each workshop emails, and whether a build's email has gone out
-- AlterTable
ALTER TABLE "Entity" ADD COLUMN "confirmAlertUserIds" TEXT;
ALTER TABLE "Job" ADD COLUMN "confirmAlerted" BOOLEAN NOT NULL DEFAULT false;

-- Builds already past Confirmation don't send one now
UPDATE "Job" SET "confirmAlerted" = true
WHERE "stage" IN ('technical_design', 'staffing', 'sampling', 'build', 'scenic', 'finish', 'final_approval', 'packaged', 'finished', 'delivery')
   OR "id" IN (SELECT "jobId" FROM "JobStage" WHERE "stage" = 'confirmation' AND "status" = 'done');
