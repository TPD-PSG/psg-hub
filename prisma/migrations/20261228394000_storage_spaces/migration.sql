-- Storage, stage 1: spaces and stacks on the site map
CREATE TABLE "StorageSpace" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "code" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "x" INTEGER NOT NULL DEFAULT 0,
    "y" INTEGER NOT NULL DEFAULT 0,
    "turned" BOOLEAN NOT NULL DEFAULT false,
    "planned" BOOLEAN NOT NULL DEFAULT false,
    "outOfUse" BOOLEAN NOT NULL DEFAULT false,
    "outOfUseReason" TEXT,
    "notes" TEXT,
    "stackedOnId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StorageSpace_stackedOnId_fkey" FOREIGN KEY ("stackedOnId") REFERENCES "StorageSpace" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "StorageSpace_code_key" ON "StorageSpace"("code");
CREATE UNIQUE INDEX "StorageSpace_stackedOnId_key" ON "StorageSpace"("stackedOnId");
