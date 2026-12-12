-- Finance › Projections stage 6: purchase tests
ALTER TABLE "ProjectionVersion" ADD COLUMN "warnBelow" REAL NOT NULL DEFAULT 0;
CREATE TABLE "ProjectionIdea" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "versionId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "nominalCode" TEXT NOT NULL,
    "partEntityId" INTEGER,
    "price" REAL NOT NULL,
    "vat" BOOLEAN NOT NULL DEFAULT true,
    "vatBack" BOOLEAN NOT NULL DEFAULT true,
    "way" TEXT NOT NULL DEFAULT 'once',
    "week" INTEGER NOT NULL,
    "depositPct" REAL,
    "balanceWeek" INTEGER,
    "deposit" REAL,
    "monthly" REAL,
    "months" INTEGER,
    "firstPayWeek" INTEGER,
    "depYears" INTEGER NOT NULL DEFAULT 0,
    "on" BOOLEAN NOT NULL DEFAULT true,
    "appliedAt" DATETIME,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProjectionIdea_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "ProjectionVersion" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ProjectionIdea_versionId_idx" ON "ProjectionIdea"("versionId");
