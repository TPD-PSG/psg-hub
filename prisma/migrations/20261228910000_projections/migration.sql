-- Finance › Projections (12 Dec 2026): company projections moved in from the workbooks.
CREATE TABLE "Projection" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "entityId" INTEGER NOT NULL,
    "yearEnd" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Projection_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Projection_entityId_yearEnd_key" ON "Projection"("entityId", "yearEnd");

CREATE TABLE "ProjectionVersion" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "projectionId" INTEGER NOT NULL,
    "number" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "source" TEXT,
    "firstWeek" DATETIME NOT NULL,
    "weeks" INTEGER NOT NULL,
    "weekNotes" TEXT NOT NULL DEFAULT '[]',
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProjectionVersion_projectionId_fkey" FOREIGN KEY ("projectionId") REFERENCES "Projection" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ProjectionVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ProjectionVersion_projectionId_number_key" ON "ProjectionVersion"("projectionId", "number");

CREATE TABLE "ProjectionLine" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "versionId" INTEGER NOT NULL,
    "section" TEXT NOT NULL,
    "dir" TEXT NOT NULL,
    "nominalCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "partEntityId" INTEGER,
    "rule" TEXT NOT NULL DEFAULT 'typed',
    "ruleData" TEXT,
    "vat" BOOLEAN NOT NULL DEFAULT true,
    "amounts" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "ProjectionLine_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "ProjectionVersion" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ProjectionLine_partEntityId_fkey" FOREIGN KEY ("partEntityId") REFERENCES "Entity" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "ProjectionLine_versionId_idx" ON "ProjectionLine"("versionId");

CREATE TABLE "ProjectionStaff" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "versionId" INTEGER NOT NULL,
    "role" TEXT NOT NULL,
    "name" TEXT,
    "company" TEXT,
    "entityId" INTEGER,
    "office" TEXT,
    "salary" REAL NOT NULL,
    "director" BOOLEAN NOT NULL DEFAULT false,
    "months" TEXT NOT NULL,
    "niOverride" REAL,
    "pensionOverride" REAL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "ProjectionStaff_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "ProjectionVersion" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ProjectionStaff_versionId_idx" ON "ProjectionStaff"("versionId");

CREATE TABLE "ProjectionCodeMatch" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "nominalCode" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL
);
