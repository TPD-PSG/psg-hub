-- Group H&S stage 3 (10 Dec 2026): risk assessment layout, sign-off and read list
ALTER TABLE "HsRiskAssessment" ADD COLUMN "description" TEXT;
ALTER TABLE "HsRiskAssessment" ADD COLUMN "affected" TEXT NOT NULL DEFAULT '{}';
ALTER TABLE "HsRiskAssessment" ADD COLUMN "ppe" TEXT;
ALTER TABLE "HsRiskAssessment" ADD COLUMN "links" TEXT;
ALTER TABLE "HsRiskAssessment" ADD COLUMN "assessedById" INTEGER;
ALTER TABLE "HsRiskAssessment" ADD COLUMN "assessedName" TEXT;
ALTER TABLE "HsRiskAssessment" ADD COLUMN "assessedPosition" TEXT;
ALTER TABLE "HsRiskAssessment" ADD COLUMN "assessedSignature" TEXT;
ALTER TABLE "HsRiskAssessment" ADD COLUMN "assessedAt" DATETIME;
ALTER TABLE "HsRiskAssessment" ADD COLUMN "counterById" INTEGER;
ALTER TABLE "HsRiskAssessment" ADD COLUMN "counterName" TEXT;
ALTER TABLE "HsRiskAssessment" ADD COLUMN "counterPosition" TEXT;
ALTER TABLE "HsRiskAssessment" ADD COLUMN "counterSignature" TEXT;
ALTER TABLE "HsRiskAssessment" ADD COLUMN "counterAt" DATETIME;
ALTER TABLE "HsRiskAssessment" ADD COLUMN "importedFrom" TEXT;
ALTER TABLE "HsHazard" ADD COLUMN "actionOwner" TEXT;
ALTER TABLE "HsHazard" ADD COLUMN "actionDue" DATETIME;
ALTER TABLE "HsHazard" ADD COLUMN "severityReason" TEXT;

CREATE TABLE "HsRaReader" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "assessmentId" INTEGER NOT NULL,
    "userId" INTEGER,
    "name" TEXT NOT NULL,
    "position" TEXT,
    "signedAt" DATETIME,
    "via" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "HsRaReader_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "HsRiskAssessment" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "HsRaReader_assessmentId_userId_key" ON "HsRaReader"("assessmentId", "userId");
CREATE INDEX "HsRaReader_assessmentId_idx" ON "HsRaReader"("assessmentId");
