-- AlterTable
ALTER TABLE "RentalHire" ADD COLUMN "acceptedVersion" INTEGER;
ALTER TABLE "RentalHire" ADD COLUMN "copiedFrom" TEXT;

-- CreateTable
CREATE TABLE "RentalQuoteVersion" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "hireId" INTEGER NOT NULL,
    "number" INTEGER NOT NULL,
    "snapshot" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "netAmount" REAL NOT NULL,
    "grossAmount" REAL NOT NULL,
    "sentAt" DATETIME,
    "note" TEXT,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RentalQuoteVersion_hireId_fkey" FOREIGN KEY ("hireId") REFERENCES "RentalHire" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RentalQuoteVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "RentalQuoteVersion_hireId_number_key" ON "RentalQuoteVersion"("hireId", "number");

