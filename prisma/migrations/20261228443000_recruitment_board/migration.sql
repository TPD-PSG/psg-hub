-- Recruitment stage 3: applicants board, stages per job, the move log, disqualify reasons, email templates
ALTER TABLE "RecJob" ADD COLUMN "stagesOff" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "RecApplicant" ADD COLUMN "stageAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "RecApplicant" ADD COLUMN "disqualifyReason" TEXT;
ALTER TABLE "RecApplicant" ADD COLUMN "disqualifiedAt" DATETIME;
ALTER TABLE "RecApplicant" ADD COLUMN "addedById" INTEGER;

CREATE TABLE "RecApplicantEvent" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "applicantId" INTEGER NOT NULL,
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" INTEGER,
    "kind" TEXT NOT NULL,
    "fromStage" TEXT,
    "toStage" TEXT,
    "text" TEXT NOT NULL,
    CONSTRAINT "RecApplicantEvent_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "RecApplicant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "RecApplicantEvent_applicantId_at_idx" ON "RecApplicantEvent"("applicantId", "at");

CREATE TABLE "RecEmailTemplate" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "companyId" INTEGER,
    "kind" TEXT NOT NULL DEFAULT 'general',
    "name" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- Applicants already in: their application is the first line of their log
INSERT INTO "RecApplicantEvent" ("applicantId", "at", "kind", "toStage", "text")
SELECT "id", "createdAt", 'applied', "stage", 'Applied' FROM "RecApplicant";
UPDATE "RecApplicant" SET "stageAt" = "createdAt";

-- Starting emails (both companies), to edit in Recruitment › Templates and approvers
INSERT INTO "RecEmailTemplate" ("kind", "name", "subject", "body", "updatedAt") VALUES
('disqualify', 'Not taken forward', 'Your application: {job_title}', 'Hello {first_name},

Thank you for applying for the {job_title} job at {company}, and for the time you took over it.

We''ve looked at your application carefully, and we won''t be taking it further this time.

We wish you all the best.

{company}', CURRENT_TIMESTAMP),
('disqualify', 'After interview', 'Your interview: {job_title}', 'Hello {first_name},

Thank you for coming to meet us about the {job_title} job at {company}.

It was a close decision, but we''ve chosen another candidate this time.

Thank you again for your time, and we wish you all the best.

{company}', CURRENT_TIMESTAMP);
