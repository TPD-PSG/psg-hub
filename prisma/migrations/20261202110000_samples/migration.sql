-- AlterTable
ALTER TABLE "JobContact" ADD COLUMN "portalToken" TEXT;

-- CreateTable
CREATE TABLE "BuildSample" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "jobId" INTEGER NOT NULL,
    "partId" INTEGER,
    "name" TEXT NOT NULL,
    "recipe" TEXT,
    "method" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "round" INTEGER NOT NULL DEFAULT 1,
    "maxRounds" INTEGER NOT NULL DEFAULT 3,
    "approvedImageId" INTEGER,
    "approvedAt" DATETIME,
    "approvedBy" TEXT,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "BuildSample_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BuildSample_partId_fkey" FOREIGN KEY ("partId") REFERENCES "BuildPart" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SampleImage" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "sampleId" INTEGER NOT NULL,
    "round" INTEGER NOT NULL,
    "fileKey" TEXT,
    "data" TEXT,
    "mime" TEXT NOT NULL,
    "caption" TEXT,
    "tags" TEXT,
    "uploadedById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SampleImage_sampleId_fkey" FOREIGN KEY ("sampleId") REFERENCES "BuildSample" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SampleRound" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "sampleId" INTEGER NOT NULL,
    "round" INTEGER NOT NULL,
    "sentAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentById" INTEGER,
    "respondedAt" DATETIME,
    "respondedBy" TEXT,
    "outcome" TEXT,
    "chosenImageId" INTEGER,
    "feedback" TEXT,
    CONSTRAINT "SampleRound_sampleId_fkey" FOREIGN KEY ("sampleId") REFERENCES "BuildSample" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "BuildSample_jobId_idx" ON "BuildSample"("jobId");

-- CreateIndex
CREATE INDEX "SampleImage_sampleId_idx" ON "SampleImage"("sampleId");

-- CreateIndex
CREATE UNIQUE INDEX "SampleRound_sampleId_round_key" ON "SampleRound"("sampleId", "round");

-- CreateIndex
CREATE UNIQUE INDEX "JobContact_portalToken_key" ON "JobContact"("portalToken");

