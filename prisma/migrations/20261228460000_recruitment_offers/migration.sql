-- Recruitment stage 5: offers (director approval, e-signature), onboarding checklist, references,
-- new starter form, policies to sign, offer/contract templates, and the staff file on the start date
CREATE TABLE "RecDocTemplate" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "companyId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RecDocTemplate_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "RecCompany" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "RecDocTemplate_companyId_kind_idx" ON "RecDocTemplate"("companyId", "kind");

CREATE TABLE "RecPolicy" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "companyId" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RecPolicy_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "RecCompany" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "RecPolicy_companyId_idx" ON "RecPolicy"("companyId");

CREATE TABLE "RecOffer" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "applicantId" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "jobTitle" TEXT NOT NULL,
    "salary" TEXT NOT NULL,
    "hours" TEXT,
    "startDate" DATETIME NOT NULL,
    "probation" TEXT NOT NULL,
    "letter" TEXT NOT NULL,
    "contract" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdById" INTEGER,
    "askedById" INTEGER,
    "askedAt" DATETIME,
    "decidedById" INTEGER,
    "decidedAt" DATETIME,
    "decisionNote" TEXT,
    "sentAt" DATETIME,
    "signedName" TEXT,
    "signature" TEXT,
    "signedAt" DATETIME,
    "signedIp" TEXT,
    "declinedAt" DATETIME,
    "declineNote" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RecOffer_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "RecApplicant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "RecOffer_code_key" ON "RecOffer"("code");
CREATE INDEX "RecOffer_applicantId_idx" ON "RecOffer"("applicantId");
CREATE INDEX "RecOffer_status_idx" ON "RecOffer"("status");

CREATE TABLE "RecOnboarding" (
    "applicantId" INTEGER NOT NULL PRIMARY KEY,
    "offerId" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "items" TEXT NOT NULL DEFAULT '{}',
    "starterSealed" TEXT,
    "starterAt" DATETIME,
    "policySigns" TEXT NOT NULL DEFAULT '[]',
    "formSentAt" DATETIME,
    "staffUserId" INTEGER,
    "staffAt" DATETIME,
    "financeSentAt" DATETIME,
    "financeDoneAt" DATETIME,
    "financeDoneById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RecOnboarding_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "RecApplicant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "RecOnboarding_code_key" ON "RecOnboarding"("code");

CREATE TABLE "RecReference" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "applicantId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "relationship" TEXT,
    "code" TEXT NOT NULL,
    "requestedAt" DATETIME,
    "reply" TEXT,
    "replierName" TEXT,
    "repliedAt" DATETIME,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RecReference_applicantId_fkey" FOREIGN KEY ("applicantId") REFERENCES "RecApplicant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "RecReference_code_key" ON "RecReference"("code");
CREATE INDEX "RecReference_applicantId_idx" ON "RecReference"("applicantId");

CREATE TABLE "StaffFile" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER,
    "email" TEXT NOT NULL,
    "personName" TEXT NOT NULL,
    "entityId" INTEGER,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "fileKey" TEXT,
    "fileData" TEXT NOT NULL DEFAULT '',
    "applicantId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "StaffFile_email_idx" ON "StaffFile"("email");
CREATE INDEX "StaffFile_userId_idx" ON "StaffFile"("userId");

-- Starter offer letter and contract summary for each company: {braces} fill in from the offer,
-- [square brackets] are for HR to replace with the company own wording
INSERT INTO "RecDocTemplate" ("companyId", "kind", "name", "body")
SELECT "id", 'offer', 'Offer letter', 'Dear {first_name},

Following your interview, I''m delighted to offer you the job of {job_title} with ' || "name" || '.

Start date: {start_date}
Salary: {salary}
Hours: {hours}
Place of work: {location}
Probation: {probation}

This offer depends on:
- proof of your right to work in the UK, checked before your start date
- two references we''re happy with
- [any other conditions, for example a driving licence check]

Your contract of employment, summarised below, sets out the full terms. [Holiday entitlement, pension and other benefits.]

To accept, please read the offer and the contract summary, then sign below.

Yours sincerely,
[Name]
[Job title]
' || "name" FROM "RecCompany";

INSERT INTO "RecDocTemplate" ("companyId", "kind", "name", "body")
SELECT "id", 'contract', 'Contract summary', 'Contract summary: {job_title}, ' || "name" || '

Employee: {name}
Job title: {job_title}
Employment type: {employment_type}
Start date: {start_date}
Probation: {probation}. [What happens during and at the end of probation.]
Salary: {salary}, paid [monthly in arrears on the last working day of the month]
Hours: {hours}. [Overtime and time off in lieu rules.]
Place of work: {location}. [Travel to venues and sites as the job needs.]
Holiday: [days a year, including or plus bank holidays; holiday year]
Notice: [notice during probation] during probation, then [notice after probation]
Pension: [workplace pension scheme and contributions]
Sickness: [how to report sickness; sick pay]

Your full written statement of terms is given to you on or before your first day. [HR: replace this summary with ' || "name" || '''s own contract wording.]' FROM "RecCompany";
