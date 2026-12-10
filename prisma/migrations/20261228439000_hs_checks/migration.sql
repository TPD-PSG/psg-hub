-- Group H&S stage 5: inspections and checks
CREATE TABLE "HsCheck" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "companyId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "place" TEXT,
    "every" INTEGER NOT NULL DEFAULT 1,
    "unit" TEXT NOT NULL DEFAULT 'month',
    "doneBy" TEXT,
    "items" TEXT NOT NULL DEFAULT '[]',
    "ownerId" INTEGER,
    "firstDue" DATETIME NOT NULL,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "HsCheck_companyId_idx" ON "HsCheck"("companyId");

CREATE TABLE "HsCheckRecord" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "checkId" INTEGER NOT NULL,
    "doneAt" DATETIME NOT NULL,
    "byId" INTEGER,
    "byName" TEXT NOT NULL,
    "passed" BOOLEAN NOT NULL,
    "answers" TEXT NOT NULL DEFAULT '[]',
    "notes" TEXT,
    "nextDue" DATETIME NOT NULL,
    "actionText" TEXT,
    "actionOwnerId" INTEGER,
    "actionDue" DATETIME,
    "actionDoneAt" DATETIME,
    "actionDoneById" INTEGER,
    "actionNote" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HsCheckRecord_checkId_fkey" FOREIGN KEY ("checkId") REFERENCES "HsCheck" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "HsCheckRecord_checkId_doneAt_idx" ON "HsCheckRecord"("checkId", "doneAt");
CREATE INDEX "HsCheckRecord_actionOwnerId_actionDoneAt_idx" ON "HsCheckRecord"("actionOwnerId", "actionDoneAt");

CREATE TABLE "HsCheckPhoto" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "recordId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "data" TEXT NOT NULL DEFAULT '',
    "fileKey" TEXT,
    CONSTRAINT "HsCheckPhoto_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "HsCheckRecord" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "HsCheckPhoto_recordId_idx" ON "HsCheckPhoto"("recordId");

-- The Cockshute checks from the plan, first due a week from when this goes live (all editable)
INSERT INTO "HsCheck" ("companyId", "name", "place", "every", "unit", "doneBy", "items", "firstDue")
SELECT "id", 'Fire alarm test', 'Cockshute', 1, 'week', 'Site team', '[]', datetime('now', '+7 days') FROM "HsCompany" WHERE "code" = 'STO';
INSERT INTO "HsCheck" ("companyId", "name", "place", "every", "unit", "doneBy", "items", "firstDue")
SELECT "id", 'First aid kits', 'Cockshute', 1, 'month', 'Site team', '[]', datetime('now', '+7 days') FROM "HsCompany" WHERE "code" = 'STO';
INSERT INTO "HsCheck" ("companyId", "name", "place", "every", "unit", "doneBy", "items", "firstDue")
SELECT "id", 'Yard and containers', 'Cockshute yard', 1, 'month', 'Storage team', '["Ground firm and level under the stacks","Stacked containers locked at every corner","Doors, seals and locks working","Pedestrian route clear and marked"]', datetime('now', '+7 days') FROM "HsCompany" WHERE "code" = 'STO';
