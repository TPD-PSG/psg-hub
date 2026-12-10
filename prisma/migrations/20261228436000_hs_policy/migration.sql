-- Group Health & Safety, stage 2 (10 Dec 2026): policy versions, read-and-sign, organisation,
-- sites, arrangements and the policies under the group policy.
ALTER TABLE "CrewSignup" ADD COLUMN "hsPolicyVersionId" INTEGER;

CREATE TABLE "HsPolicyVersion" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "number" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "statement" TEXT,
    "generalPolicy" TEXT,
    "arrangementsText" TEXT,
    "issuedAt" DATETIME,
    "reviewDue" DATETIME,
    "signedById" INTEGER,
    "signedName" TEXT,
    "signedRole" TEXT,
    "signature" TEXT,
    "snapshot" TEXT,
    "fileName" TEXT,
    "fileMime" TEXT,
    "fileKey" TEXT,
    "fileData" TEXT,
    "publicToken" TEXT NOT NULL,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE UNIQUE INDEX "HsPolicyVersion_number_key" ON "HsPolicyVersion"("number");
CREATE UNIQUE INDEX "HsPolicyVersion_publicToken_key" ON "HsPolicyVersion"("publicToken");

CREATE TABLE "HsPolicyRead" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "versionId" INTEGER NOT NULL,
    "userId" INTEGER,
    "crewId" INTEGER,
    "name" TEXT NOT NULL,
    "via" TEXT NOT NULL DEFAULT 'hub',
    "signedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HsPolicyRead_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "HsPolicyVersion" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "HsPolicyRead_versionId_userId_key" ON "HsPolicyRead"("versionId", "userId");
CREATE UNIQUE INDEX "HsPolicyRead_versionId_crewId_key" ON "HsPolicyRead"("versionId", "crewId");

CREATE TABLE "HsRole" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "title" TEXT NOT NULL,
    "userId" INTEGER,
    "name" TEXT,
    "position" TEXT,
    "covers" TEXT,
    "companyId" INTEGER,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "HsSite" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "companyId" INTEGER,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "HsArrangement" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "label" TEXT NOT NULL,
    "values" TEXT NOT NULL DEFAULT '{}',
    "sortOrder" INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE "HsSubPolicy" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "complianceItemId" INTEGER,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "archived" BOOLEAN NOT NULL DEFAULT false
);

-- Starting rows from the build plan: the roles with nobody named yet (Toby fills them in), the two
-- sites on the mock-up, the arrangement lines, and the policies the plan lists.
INSERT INTO "HsRole" ("title", "covers", "companyId", "sortOrder") VALUES
  ('Overall responsibility', 'Whole group', NULL, 1),
  ('H&S lead, productions and events', 'PSG productions and events', (SELECT "id" FROM "HsCompany" WHERE "code" = 'PSG'), 2),
  ('H&S lead, Rentals & Crew', 'Warehouse, crew', (SELECT "id" FROM "HsCompany" WHERE "code" = 'REN'), 3),
  ('H&S lead, The Workshop Stoke', 'Workshop, TWS staff and freelancers', (SELECT "id" FROM "HsCompany" WHERE "code" = 'TWS'), 4),
  ('Site lead, Cockshute and Storage', 'Building, yard, containers', (SELECT "id" FROM "HsCompany" WHERE "code" = 'STO'), 5),
  ('Competent advice', 'Whole group', NULL, 6);
INSERT INTO "HsSite" ("name", "companyId", "sortOrder") VALUES
  ('Cockshute', (SELECT "id" FROM "HsCompany" WHERE "code" = 'STO'), 1),
  ('On tour / events', (SELECT "id" FROM "HsCompany" WHERE "code" = 'PSG'), 2);
INSERT INTO "HsArrangement" ("label", "sortOrder") VALUES
  ('First aiders', 1), ('Fire marshals', 2), ('Assembly point', 3), ('Accident book', 4), ('Fire alarm test', 5);
INSERT INTO "HsSubPolicy" ("name", "sortOrder") VALUES
  ('COSHH', 1), ('PPE', 2), ('Fire safety', 3), ('First aid', 4), ('Drugs and alcohol', 5);
