-- CreateTable
CREATE TABLE "HsMethodStatement" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "packId" INTEGER NOT NULL,
    "number" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "steps" TEXT NOT NULL DEFAULT '[]',
    "raIds" TEXT NOT NULL DEFAULT '[]',
    "ppe" TEXT,
    "equipment" TEXT,
    "tickets" TEXT,
    "writtenById" INTEGER,
    "writtenName" TEXT,
    "writtenAt" DATETIME,
    "reviewedById" INTEGER,
    "reviewedName" TEXT,
    "reviewedAt" DATETIME,
    "reviewNote" TEXT,
    "counterById" INTEGER,
    "counterName" TEXT,
    "counterSignature" TEXT,
    "counterAt" DATETIME,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "HsMethodStatement_packId_fkey" FOREIGN KEY ("packId") REFERENCES "HsShowPack" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "HsMethodStatement_packId_number_key" ON "HsMethodStatement"("packId", "number");

