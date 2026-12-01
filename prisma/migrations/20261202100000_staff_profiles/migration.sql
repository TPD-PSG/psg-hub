-- CreateTable
CREATE TABLE "StaffProfile" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "entityId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "photoKey" TEXT,
    "photoData" TEXT,
    "photoMime" TEXT,
    "primaryDiscipline" TEXT,
    "secondaryDiscipline" TEXT,
    "tertiaryDiscipline" TEXT,
    "experience" TEXT,
    "dayRate" REAL,
    "weekRate" REAL,
    "monthRate" REAL,
    "notes" TEXT,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "invitedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StaffProfile_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "StaffAvailability" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "profileId" INTEGER NOT NULL,
    "fromDate" DATETIME NOT NULL,
    "toDate" DATETIME NOT NULL,
    "note" TEXT,
    CONSTRAINT "StaffAvailability_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "StaffProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "BuildStaff" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "jobId" INTEGER NOT NULL,
    "profileId" INTEGER NOT NULL,
    "department" TEXT NOT NULL,
    "head" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'contacted',
    "days" REAL,
    "startDate" DATETIME,
    "endDate" DATETIME,
    "pieces" TEXT,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "BuildStaff_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BuildStaff_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "StaffProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "StaffProfile_entityId_idx" ON "StaffProfile"("entityId");

-- CreateIndex
CREATE INDEX "StaffAvailability_profileId_idx" ON "StaffAvailability"("profileId");

-- CreateIndex
CREATE INDEX "BuildStaff_profileId_idx" ON "BuildStaff"("profileId");

-- CreateIndex
CREATE UNIQUE INDEX "BuildStaff_jobId_profileId_department_key" ON "BuildStaff"("jobId", "profileId", "department");

