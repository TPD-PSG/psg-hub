-- AlterTable
ALTER TABLE "BuildStaff" ADD COLUMN "offeredAt" DATETIME;

-- CreateTable
CREATE TABLE "BuildStaffWeek" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "bookingId" INTEGER NOT NULL,
    "monday" DATETIME NOT NULL,
    "days" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'offered',
    "answeredAt" DATETIME,
    CONSTRAINT "BuildStaffWeek_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "BuildStaff" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "BuildStaffWeek_bookingId_monday_key" ON "BuildStaffWeek"("bookingId", "monday");

