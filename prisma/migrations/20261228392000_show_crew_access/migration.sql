-- Phone apps stage 4 (9 Dec 2026): freelancers on a show
ALTER TABLE "HSDocument" ADD COLUMN "crewSign" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "HSDocument" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "HSDocument" ADD COLUMN "versionAt" DATETIME;
ALTER TABLE "ToolboxTalkSignature" ADD COLUMN "crewId" INTEGER;
ALTER TABLE "TaskList" ADD COLUMN "sharedWithCrew" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Task" ADD COLUMN "doneByName" TEXT;
ALTER TABLE "Task" ADD COLUMN "doneAt" DATETIME;
ALTER TABLE "Task" ADD COLUMN "doneByCrewId" INTEGER;

CREATE TABLE "HSDocumentSign" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "hsDocumentId" INTEGER NOT NULL,
    "version" INTEGER NOT NULL,
    "crewId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "signedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HSDocumentSign_hsDocumentId_fkey" FOREIGN KEY ("hsDocumentId") REFERENCES "HSDocument" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "HSDocumentSign_crewId_fkey" FOREIGN KEY ("crewId") REFERENCES "Crew" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "HSDocumentSign_hsDocumentId_version_crewId_key" ON "HSDocumentSign"("hsDocumentId", "version", "crewId");

CREATE TABLE "ShowCrewAccess" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "productionId" INTEGER NOT NULL,
    "crewId" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'asked',
    "source" TEXT NOT NULL DEFAULT 'booking',
    "askedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" DATETIME,
    "decidedById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ShowCrewAccess_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ShowCrewAccess_crewId_fkey" FOREIGN KEY ("crewId") REFERENCES "Crew" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ShowCrewAccess_productionId_crewId_key" ON "ShowCrewAccess"("productionId", "crewId");
CREATE INDEX "ShowCrewAccess_crewId_status_idx" ON "ShowCrewAccess"("crewId", "status");

CREATE TABLE "ShowCrewVenueDoc" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "productionId" INTEGER NOT NULL,
    "venueDocumentId" INTEGER NOT NULL,
    CONSTRAINT "ShowCrewVenueDoc_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ShowCrewVenueDoc_productionId_venueDocumentId_key" ON "ShowCrewVenueDoc"("productionId", "venueDocumentId");
