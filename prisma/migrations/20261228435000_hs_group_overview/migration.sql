-- Group Health & Safety, stage 1 (10 Dec 2026): the companies the section covers, and the risk
-- assessment register's tables (filled in from stage 3).
CREATE TABLE "HsCompany" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "entityId" INTEGER,
    "productions" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HsCompany_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "HsCompany_code_key" ON "HsCompany"("code");

CREATE TABLE "HsRiskAssessment" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "companyId" INTEGER NOT NULL,
    "ref" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "location" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "reviewDue" DATETIME,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "HsRiskAssessment_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "HsCompany" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "HsRiskAssessment_ref_key" ON "HsRiskAssessment"("ref");
CREATE INDEX "HsRiskAssessment_companyId_status_idx" ON "HsRiskAssessment"("companyId", "status");

CREATE TABLE "HsHazard" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "assessmentId" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "hazard" TEXT NOT NULL,
    "effects" TEXT,
    "likelihood" INTEGER NOT NULL,
    "severity" INTEGER NOT NULL,
    "controls" TEXT,
    "furtherAction" TEXT,
    "revisedLikelihood" INTEGER,
    "revisedSeverity" INTEGER,
    CONSTRAINT "HsHazard_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "HsRiskAssessment" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "HsHazard_assessmentId_idx" ON "HsHazard"("assessmentId");

-- The four companies (Night Run, x-over and Stagecycle aren't covered: Toby, 10 Dec 2026), linked to
-- their Hub company where one is plain to find; admins can change the links on the H&S overview.
INSERT INTO "HsCompany" ("code", "name", "entityId", "productions", "sortOrder") VALUES
  ('PSG', 'PSG productions and events', (SELECT "id" FROM "Entity" WHERE "archived" = false AND "name" LIKE 'Production Solutions%' ORDER BY "sortOrder", "id" LIMIT 1), true, 1),
  ('REN', 'PSG Rentals & Crew', (SELECT "id" FROM "Entity" WHERE "archived" = false AND "spaceKind" = 'rentals' ORDER BY "sortOrder", "id" LIMIT 1), false, 2),
  ('TWS', 'The Workshop Stoke', (SELECT "id" FROM "Entity" WHERE "archived" = false AND "spaceKind" = 'workshop' AND ("slug" = 'tws' OR "name" LIKE '%Workshop%') ORDER BY "sortOrder", "id" LIMIT 1), false, 3),
  ('STO', 'Cockshute site and Storage', NULL, false, 4);
