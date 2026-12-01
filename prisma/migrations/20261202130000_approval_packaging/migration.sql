-- AlterTable
ALTER TABLE "Job" ADD COLUMN "labelSubtitle" TEXT;
ALTER TABLE "Job" ADD COLUMN "labelTitle" TEXT;

-- CreateTable
CREATE TABLE "PieceApproval" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "partId" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'todo',
    "round" INTEGER NOT NULL DEFAULT 0,
    "approvedAt" DATETIME,
    "approvedBy" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PieceApproval_partId_fkey" FOREIGN KEY ("partId") REFERENCES "BuildPart" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PieceApprovalRound" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "approvalId" INTEGER NOT NULL,
    "round" INTEGER NOT NULL,
    "fileKey" TEXT,
    "data" TEXT,
    "mime" TEXT NOT NULL,
    "note" TEXT,
    "sentAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentById" INTEGER,
    "answer" TEXT,
    "feedback" TEXT,
    "answeredBy" TEXT,
    "answeredAt" DATETIME,
    CONSTRAINT "PieceApprovalRound_approvalId_fkey" FOREIGN KEY ("approvalId") REFERENCES "PieceApproval" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PiecePackage" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "partId" INTEGER NOT NULL,
    "itemNumber" INTEGER,
    "packaging" TEXT,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unit" TEXT,
    "locationId" INTEGER,
    "weightKg" REAL,
    "weightNote" TEXT,
    "loadingPosition" TEXT,
    "trailer" TEXT,
    "loadingAt" DATETIME,
    "photoId" INTEGER,
    "labelPrintedAt" DATETIME,
    "completedAt" DATETIME,
    "completedById" INTEGER,
    "loadedAt" DATETIME,
    "storedPieceId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PiecePackage_partId_fkey" FOREIGN KEY ("partId") REFERENCES "BuildPart" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PiecePackage_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "StorageLocation" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "PieceApproval_partId_key" ON "PieceApproval"("partId");

-- CreateIndex
CREATE UNIQUE INDEX "PieceApprovalRound_approvalId_round_key" ON "PieceApprovalRound"("approvalId", "round");

-- CreateIndex
CREATE UNIQUE INDEX "PiecePackage_partId_key" ON "PiecePackage"("partId");

