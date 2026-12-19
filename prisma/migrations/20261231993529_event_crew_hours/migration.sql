-- Events stage 3.4: crew breaks marked on the day, and hours alerts already sent
CREATE TABLE "EventCrewBreak" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "clockId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "byId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "EventCrewBreak_clockId_idx" ON "EventCrewBreak"("clockId");

CREATE TABLE "EventHoursAlert" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "clockId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "sentAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "EventHoursAlert_clockId_kind_key" ON "EventHoursAlert"("clockId", "kind");
