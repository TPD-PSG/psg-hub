-- CreateTable
CREATE TABLE "StorageItem" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "code" TEXT NOT NULL,
    "bookingId" INTEGER NOT NULL,
    "spaceId" INTEGER,
    "position" TEXT,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'scenery',
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "lengthMm" INTEGER,
    "widthMm" INTEGER,
    "heightMm" INTEGER,
    "weightKg" REAL,
    "clientRef" TEXT,
    "value" REAL,
    "condition" TEXT NOT NULL DEFAULT 'good',
    "conditionNote" TEXT,
    "highUnitOk" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'in',
    "source" TEXT NOT NULL DEFAULT 'hand',
    "storedPieceId" INTEGER,
    "rentalUnitId" INTEGER,
    "notes" TEXT,
    "checkedInAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "checkedInById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StorageItem_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "StorageBooking" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "StorageItem_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "StorageSpace" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "StorageItemPhoto" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "itemId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "fileKey" TEXT,
    "data" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StorageItemPhoto_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "StorageItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "StorageMove" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "bookingId" INTEGER NOT NULL,
    "direction" TEXT NOT NULL,
    "date" DATETIME NOT NULL,
    "staff" INTEGER NOT NULL DEFAULT 0,
    "hours" REAL NOT NULL DEFAULT 0,
    "signedBy" TEXT,
    "note" TEXT,
    "finishedAt" DATETIME,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StorageMove_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "StorageBooking" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StorageMove_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "StorageMoveItem" (
    "moveId" INTEGER NOT NULL,
    "itemId" INTEGER NOT NULL,
    "condition" TEXT,

    PRIMARY KEY ("moveId", "itemId"),
    CONSTRAINT "StorageMoveItem_moveId_fkey" FOREIGN KEY ("moveId") REFERENCES "StorageMove" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StorageMoveItem_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "StorageItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "StorageItemRequest" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "bookingId" INTEGER NOT NULL,
    "wantedOn" DATETIME NOT NULL,
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'open',
    "declineReason" TEXT,
    "requestedBy" TEXT NOT NULL,
    "requestedById" INTEGER,
    "moveId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StorageItemRequest_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "StorageBooking" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StorageItemRequest_moveId_fkey" FOREIGN KEY ("moveId") REFERENCES "StorageMove" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "StorageItemRequestItem" (
    "requestId" INTEGER NOT NULL,
    "itemId" INTEGER NOT NULL,

    PRIMARY KEY ("requestId", "itemId"),
    CONSTRAINT "StorageItemRequestItem_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "StorageItemRequest" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StorageItemRequestItem_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "StorageItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "StorageItem_code_key" ON "StorageItem"("code");

-- CreateIndex
CREATE INDEX "StorageItem_bookingId_idx" ON "StorageItem"("bookingId");

-- CreateIndex
CREATE INDEX "StorageItem_spaceId_idx" ON "StorageItem"("spaceId");

-- CreateIndex
CREATE INDEX "StorageItemPhoto_itemId_idx" ON "StorageItemPhoto"("itemId");

-- CreateIndex
CREATE INDEX "StorageMove_bookingId_idx" ON "StorageMove"("bookingId");

-- CreateIndex
CREATE INDEX "StorageMoveItem_itemId_idx" ON "StorageMoveItem"("itemId");

-- CreateIndex
CREATE UNIQUE INDEX "StorageItemRequest_moveId_key" ON "StorageItemRequest"("moveId");

-- CreateIndex
CREATE INDEX "StorageItemRequest_bookingId_status_idx" ON "StorageItemRequest"("bookingId", "status");

