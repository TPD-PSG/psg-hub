-- AlterTable
ALTER TABLE "HsMethodStatement" ADD COLUMN "fromLibraryId" INTEGER;

-- CreateTable
CREATE TABLE "HsMsLibrary" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "phases" TEXT,
    "steps" TEXT NOT NULL DEFAULT '[]',
    "ppe" TEXT,
    "equipment" TEXT,
    "tickets" TEXT,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdById" INTEGER,
    "updatedName" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

