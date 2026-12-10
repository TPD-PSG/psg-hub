-- CreateTable
CREATE TABLE "StorageMapPlan" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "areaId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "fileKey" TEXT,
    "data" TEXT,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "opacity" REAL NOT NULL DEFAULT 0.5,
    "uploadedById" INTEGER,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StorageMapPlan_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "StorageMapPlan_areaId_key" ON "StorageMapPlan"("areaId");

