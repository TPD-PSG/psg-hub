-- AlterTable
ALTER TABLE "PurchaseOrder" ADD COLUMN "buildStaffId" INTEGER;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_BuildStaff" (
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
    "offeredAt" DATETIME,
    "offeredById" INTEGER,
    "payBasis" TEXT NOT NULL DEFAULT 'day',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "BuildStaff_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BuildStaff_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "StaffProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_BuildStaff" ("createdAt", "days", "department", "endDate", "head", "id", "jobId", "notes", "offeredAt", "pieces", "profileId", "startDate", "status", "updatedAt") SELECT "createdAt", "days", "department", "endDate", "head", "id", "jobId", "notes", "offeredAt", "pieces", "profileId", "startDate", "status", "updatedAt" FROM "BuildStaff";
DROP TABLE "BuildStaff";
ALTER TABLE "new_BuildStaff" RENAME TO "BuildStaff";
CREATE INDEX "BuildStaff_profileId_idx" ON "BuildStaff"("profileId");
CREATE UNIQUE INDEX "BuildStaff_jobId_profileId_department_key" ON "BuildStaff"("jobId", "profileId", "department");
CREATE TABLE "new_BuildStaffWeek" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "bookingId" INTEGER NOT NULL,
    "monday" DATETIME NOT NULL,
    "days" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'offered',
    "answeredAt" DATETIME,
    "workedDays" REAL,
    "confirmedById" INTEGER,
    "confirmedAt" DATETIME,
    "invoiceId" INTEGER,
    CONSTRAINT "BuildStaffWeek_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "BuildStaff" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BuildStaffWeek_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_BuildStaffWeek" ("answeredAt", "bookingId", "days", "id", "monday", "status") SELECT "answeredAt", "bookingId", "days", "id", "monday", "status" FROM "BuildStaffWeek";
DROP TABLE "BuildStaffWeek";
ALTER TABLE "new_BuildStaffWeek" RENAME TO "BuildStaffWeek";
CREATE UNIQUE INDEX "BuildStaffWeek_bookingId_monday_key" ON "BuildStaffWeek"("bookingId", "monday");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrder_buildStaffId_key" ON "PurchaseOrder"("buildStaffId");

