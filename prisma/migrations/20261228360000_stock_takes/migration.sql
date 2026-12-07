-- CreateTable
CREATE TABLE "StockTake" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "entityId" INTEGER NOT NULL,
    "number" INTEGER NOT NULL,
    "section" TEXT,
    "status" TEXT NOT NULL DEFAULT 'counting',
    "note" TEXT,
    "startedById" INTEGER,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedById" INTEGER,
    "finishedAt" DATETIME,
    "applied" INTEGER,
    "value" REAL,
    CONSTRAINT "StockTake_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StockTake_startedById_fkey" FOREIGN KEY ("startedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "StockTake_finishedById_fkey" FOREIGN KEY ("finishedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "StockTakeLine" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "takeId" INTEGER NOT NULL,
    "itemId" INTEGER NOT NULL,
    "expected" REAL,
    "counted" REAL,
    "countedById" INTEGER,
    "countedAt" DATETIME,
    "note" TEXT,
    "applied" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "StockTakeLine_takeId_fkey" FOREIGN KEY ("takeId") REFERENCES "StockTake" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StockTakeLine_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "StockItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StockTakeLine_countedById_fkey" FOREIGN KEY ("countedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "StockTake_entityId_status_idx" ON "StockTake"("entityId", "status");

-- CreateIndex
CREATE INDEX "StockTakeLine_itemId_idx" ON "StockTakeLine"("itemId");

-- CreateIndex
CREATE UNIQUE INDEX "StockTakeLine_takeId_itemId_key" ON "StockTakeLine"("takeId", "itemId");

