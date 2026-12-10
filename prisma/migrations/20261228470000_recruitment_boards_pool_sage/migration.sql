-- Recruitment stage 6: talent pool consent renewal, deletion log, and the one-off move from Sage HR
ALTER TABLE "RecApplicant" ADD COLUMN "consentCode" TEXT;
ALTER TABLE "RecApplicant" ADD COLUMN "consentAskedAt" DATETIME;
ALTER TABLE "RecApplicant" ADD COLUMN "sageId" TEXT;
CREATE UNIQUE INDEX "RecApplicant_consentCode_key" ON "RecApplicant"("consentCode");
CREATE UNIQUE INDEX "RecApplicant_sageId_key" ON "RecApplicant"("sageId");
ALTER TABLE "RecJob" ADD COLUMN "sageId" TEXT;
CREATE UNIQUE INDEX "RecJob_sageId_key" ON "RecJob"("sageId");

CREATE TABLE "RecDeletionLog" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rule" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "files" INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE "RecSageImport" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "byId" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'checked',
    "data" TEXT NOT NULL,
    "summary" TEXT,
    "importedAt" DATETIME
);
