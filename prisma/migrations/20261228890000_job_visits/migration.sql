-- Planned visits to the workshop for a build (12 Dec 2026), shown on Stage Door's reception tablet
CREATE TABLE "JobVisit" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "jobId" INTEGER NOT NULL,
    "date" DATETIME NOT NULL,
    "contactId" INTEGER,
    "name" TEXT NOT NULL,
    "company" TEXT,
    "role" TEXT,
    "notes" TEXT,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "JobVisit_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "JobVisit_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "JobContact" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "JobVisit_jobId_idx" ON "JobVisit"("jobId");
CREATE INDEX "JobVisit_date_idx" ON "JobVisit"("date");
