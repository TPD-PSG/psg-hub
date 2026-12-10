-- Recruitment stage 4: applicant record, interviews with a booking link, scorecards, stage actions
ALTER TABLE "RecJob" ADD COLUMN "teamIds" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "RecJob" ADD COLUMN "stageActions" TEXT NOT NULL DEFAULT '{}';
ALTER TABLE "RecJob" ADD COLUMN "taskBrief" TEXT;
ALTER TABLE "RecJob" ADD COLUMN "scoreCriteria" TEXT;
ALTER TABLE "RecApplicant" ADD COLUMN "experience" TEXT;

CREATE TABLE "RecComment" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "applicantId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RecComment_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "RecApplicant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "RecComment_applicantId_idx" ON "RecComment"("applicantId");

CREATE TABLE "RecTask" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "applicantId" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "dueAt" DATETIME,
    "assigneeId" INTEGER,
    "doneAt" DATETIME,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RecTask_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "RecApplicant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "RecTask_applicantId_idx" ON "RecTask"("applicantId");
CREATE INDEX "RecTask_assigneeId_doneAt_idx" ON "RecTask"("assigneeId", "doneAt");

CREATE TABLE "RecInterview" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "applicantId" INTEGER NOT NULL,
    "stage" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "lengthMins" INTEGER NOT NULL DEFAULT 60,
    "whereKind" TEXT NOT NULL DEFAULT 'in_person',
    "whereText" TEXT,
    "onlineUrl" TEXT,
    "interviewerIds" TEXT NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'offered',
    "startAt" DATETIME,
    "code" TEXT NOT NULL,
    "seq" INTEGER NOT NULL DEFAULT 0,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RecInterview_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "RecApplicant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "RecInterview_code_key" ON "RecInterview"("code");
CREATE INDEX "RecInterview_applicantId_idx" ON "RecInterview"("applicantId");
CREATE INDEX "RecInterview_status_startAt_idx" ON "RecInterview"("status", "startAt");

CREATE TABLE "RecInterviewSlot" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "interviewId" INTEGER NOT NULL,
    "startAt" DATETIME NOT NULL,
    CONSTRAINT "RecInterviewSlot_interviewId_fkey" FOREIGN KEY ("interviewId") REFERENCES "RecInterview" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "RecInterviewSlot_interviewId_idx" ON "RecInterviewSlot"("interviewId");

CREATE TABLE "RecScorecard" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "applicantId" INTEGER NOT NULL,
    "stage" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "ratings" TEXT NOT NULL,
    "overall" INTEGER NOT NULL,
    "recommend" TEXT NOT NULL,
    "note" TEXT,
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RecScorecard_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "RecApplicant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "RecScorecard_applicantId_stage_userId_key" ON "RecScorecard"("applicantId", "stage", "userId");

-- A starting email for the practical task stage (its brief is added below the message)
INSERT INTO "RecEmailTemplate" ("kind", "name", "subject", "body", "updatedAt") VALUES
('general', 'Practical task', 'Your practical task: {job_title}', 'Hello {first_name},

Thank you for your time so far. The next step for the {job_title} job is a short practical task. The details are below.

If you have any questions, reply to this email.

{company}', CURRENT_TIMESTAMP);
