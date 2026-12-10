-- Recruitment, stage 2 (10 Dec 2026): each job's apply form, when it was first published, and the
-- applications that come in from the careers pages with their CVs and photos of work.
ALTER TABLE "RecJob" ADD COLUMN "applyForm" TEXT;
ALTER TABLE "RecJob" ADD COLUMN "postedAt" DATETIME;

CREATE TABLE "RecApplicant" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "jobId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "address" TEXT,
    "rightToWork" BOOLEAN NOT NULL DEFAULT true,
    "portfolio" TEXT,
    "answers" TEXT,
    "consent" TEXT NOT NULL DEFAULT 'job',
    "consentAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "source" TEXT NOT NULL DEFAULT 'hub',
    "stage" TEXT NOT NULL DEFAULT 'new',
    "status" TEXT NOT NULL DEFAULT 'active',
    "deleteAfter" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RecApplicant_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "RecJob" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "RecApplicant_jobId_stage_idx" ON "RecApplicant"("jobId", "stage");
CREATE INDEX "RecApplicant_email_idx" ON "RecApplicant"("email");

CREATE TABLE "RecApplicantFile" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "applicantId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "fileKey" TEXT,
    "fileData" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RecApplicantFile_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "RecApplicant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "RecApplicantFile_applicantId_idx" ON "RecApplicantFile"("applicantId");

-- Jobs already published get today as their posting date
UPDATE "RecJob" SET "postedAt" = "updatedAt" WHERE "visibility" = 'published';
