-- Rentals website stage 5 (11 Dec 2026): the Friday offers email
-- AlterTable
ALTER TABLE "RentalHire" ADD COLUMN "offerEmailId" INTEGER;

-- CreateTable
CREATE TABLE "RentalEmail" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "entityId" INTEGER NOT NULL,
    "sendAt" DATETIME NOT NULL,
    "subject" TEXT NOT NULL,
    "intro" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "approvedById" INTEGER,
    "approvedAt" DATETIME,
    "startedAt" DATETIME,
    "sentAt" DATETIME,
    "recipients" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RentalEmail_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RentalEmailSend" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "emailId" INTEGER NOT NULL,
    "to" TEXT NOT NULL,
    "name" TEXT,
    "clientId" INTEGER,
    "token" TEXT NOT NULL,
    "sentAt" DATETIME,
    "error" TEXT,
    "openedAt" DATETIME,
    "clickedAt" DATETIME,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "RentalEmailSend_emailId_fkey" FOREIGN KEY ("emailId") REFERENCES "RentalEmail" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RentalEmailOptOut" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "email" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_RentalOfferSettings" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "entityId" INTEGER NOT NULL,
    "quietPct" REAL NOT NULL DEFAULT 25,
    "veryQuietPct" REAL NOT NULL DEFAULT 40,
    "autoFill" BOOLEAN NOT NULL DEFAULT true,
    "emailApprovers" TEXT NOT NULL DEFAULT '[]',
    "emailAutoDraft" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "RentalOfferSettings_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_RentalOfferSettings" ("autoFill", "entityId", "id", "quietPct", "veryQuietPct") SELECT "autoFill", "entityId", "id", "quietPct", "veryQuietPct" FROM "RentalOfferSettings";
DROP TABLE "RentalOfferSettings";
ALTER TABLE "new_RentalOfferSettings" RENAME TO "RentalOfferSettings";
CREATE UNIQUE INDEX "RentalOfferSettings_entityId_key" ON "RentalOfferSettings"("entityId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "RentalEmail_entityId_sendAt_idx" ON "RentalEmail"("entityId", "sendAt");

-- CreateIndex
CREATE UNIQUE INDEX "RentalEmailSend_token_key" ON "RentalEmailSend"("token");

-- CreateIndex
CREATE UNIQUE INDEX "RentalEmailSend_emailId_to_key" ON "RentalEmailSend"("emailId", "to");

-- CreateIndex
CREATE UNIQUE INDEX "RentalEmailOptOut_email_key" ON "RentalEmailOptOut"("email");

