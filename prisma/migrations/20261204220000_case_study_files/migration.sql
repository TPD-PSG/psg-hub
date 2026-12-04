-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_CaseStudy" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "title" TEXT NOT NULL,
    "client" TEXT,
    "venue" TEXT,
    "startDate" DATETIME,
    "endDate" DATETIME,
    "audience" INTEGER,
    "sectors" TEXT,
    "whatWeDid" TEXT,
    "results" TEXT,
    "productionId" INTEGER,
    "jobId" INTEGER,
    "opportunityId" INTEGER,
    "okToName" BOOLEAN NOT NULL DEFAULT false,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CaseStudy_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CaseStudy_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CaseStudy_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_CaseStudy" ("archived", "audience", "client", "createdAt", "endDate", "id", "jobId", "okToName", "productionId", "results", "sectors", "startDate", "title", "updatedAt", "venue", "whatWeDid") SELECT "archived", "audience", "client", "createdAt", "endDate", "id", "jobId", "okToName", "productionId", "results", "sectors", "startDate", "title", "updatedAt", "venue", "whatWeDid" FROM "CaseStudy";
DROP TABLE "CaseStudy";
ALTER TABLE "new_CaseStudy" RENAME TO "CaseStudy";
CREATE TABLE "new_CaseStudyPhoto" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "caseStudyId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'photo',
    "mime" TEXT NOT NULL,
    "fileKey" TEXT,
    "data" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CaseStudyPhoto_caseStudyId_fkey" FOREIGN KEY ("caseStudyId") REFERENCES "CaseStudy" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_CaseStudyPhoto" ("caseStudyId", "createdAt", "data", "fileKey", "id", "mime", "name") SELECT "caseStudyId", "createdAt", "data", "fileKey", "id", "mime", "name" FROM "CaseStudyPhoto";
DROP TABLE "CaseStudyPhoto";
ALTER TABLE "new_CaseStudyPhoto" RENAME TO "CaseStudyPhoto";
CREATE INDEX "CaseStudyPhoto_caseStudyId_idx" ON "CaseStudyPhoto"("caseStudyId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

