-- Recruitment, stage 1 (10 Dec 2026): the two recruiting companies with their approvers, advert
-- templates, jobs and each job's log.
CREATE TABLE "RecCompany" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "entityId" INTEGER,
    "approverIds" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RecCompany_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "RecCompany_code_key" ON "RecCompany"("code");

CREATE TABLE "RecAdvertTemplate" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "companyId" INTEGER,
    "name" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RecAdvertTemplate_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "RecCompany" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE "RecJob" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "companyId" INTEGER NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "team" TEXT,
    "location" TEXT,
    "employmentType" TEXT,
    "salary" TEXT,
    "hours" TEXT,
    "hiringManagerId" INTEGER,
    "fillBy" DATETIME,
    "numberToHire" INTEGER NOT NULL DEFAULT 1,
    "priority" TEXT NOT NULL DEFAULT 'normal',
    "closingDate" DATETIME,
    "advert" TEXT,
    "budgeted" BOOLEAN,
    "visibility" TEXT NOT NULL DEFAULT 'draft',
    "approval" TEXT NOT NULL DEFAULT 'none',
    "askedById" INTEGER,
    "askedAt" DATETIME,
    "decidedById" INTEGER,
    "decidedAt" DATETIME,
    "approvalNote" TEXT,
    "status" TEXT NOT NULL DEFAULT 'open',
    "closedAt" DATETIME,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RecJob_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "RecCompany" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "RecJob_slug_key" ON "RecJob"("slug");
CREATE INDEX "RecJob_companyId_status_idx" ON "RecJob"("companyId", "status");

CREATE TABLE "RecJobEvent" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "jobId" INTEGER NOT NULL,
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" INTEGER,
    "text" TEXT NOT NULL,
    CONSTRAINT "RecJobEvent_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "RecJob" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "RecJobEvent_jobId_at_idx" ON "RecJobEvent"("jobId", "at");

-- The two companies (Toby, 10 Dec 2026: rentals, crew and Night Run roles are employed by PSG),
-- linked to their Hub company where one is plain to find; admins can change it in Recruitment settings.
INSERT INTO "RecCompany" ("code", "name", "entityId", "sortOrder") VALUES
  ('PSG', 'Production Solutions Group', (SELECT "id" FROM "Entity" WHERE "archived" = false AND "name" LIKE 'Production Solutions%' ORDER BY "sortOrder", "id" LIMIT 1), 1),
  ('TWS', 'The Workshop Stoke', (SELECT "id" FROM "Entity" WHERE "archived" = false AND "spaceKind" = 'workshop' AND ("slug" = 'tws' OR "name" LIKE '%Workshop%') ORDER BY "sortOrder", "id" LIMIT 1), 2);
