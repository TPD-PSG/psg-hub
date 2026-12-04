-- CreateTable
CREATE TABLE "LibraryAnswer" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "title" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "text" TEXT NOT NULL DEFAULT '',
    "ownerId" INTEGER,
    "reviewedAt" DATETIME,
    "reviewMonths" INTEGER NOT NULL DEFAULT 6,
    "timesUsed" INTEGER NOT NULL DEFAULT 0,
    "avgScore" REAL,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "LibraryAnswer_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CaseStudy" (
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
    "okToName" BOOLEAN NOT NULL DEFAULT false,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CaseStudy_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CaseStudy_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CaseStudyPhoto" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "caseStudyId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "fileKey" TEXT,
    "data" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CaseStudyPhoto_caseStudyId_fkey" FOREIGN KEY ("caseStudyId") REFERENCES "CaseStudy" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CompanyProfile" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "entityId" INTEGER NOT NULL,
    "legalName" TEXT,
    "companyNumber" TEXT,
    "vatNumber" TEXT,
    "icoNumber" TEXT,
    "registeredAddress" TEXT,
    "tradingAddress" TEXT,
    "website" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "founded" INTEGER,
    "employees" INTEGER,
    "about" TEXT,
    "turnover" TEXT,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CompanyProfile_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "BidCv" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "role" TEXT,
    "userId" INTEGER,
    "summary" TEXT,
    "experience" TEXT,
    "qualifications" TEXT,
    "reviewedAt" DATETIME,
    "fileName" TEXT,
    "fileMime" TEXT,
    "fileKey" TEXT,
    "fileData" TEXT,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "BidCv_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "CaseStudyPhoto_caseStudyId_idx" ON "CaseStudyPhoto"("caseStudyId");

-- CreateIndex
CREATE UNIQUE INDEX "CompanyProfile_entityId_key" ON "CompanyProfile"("entityId");

