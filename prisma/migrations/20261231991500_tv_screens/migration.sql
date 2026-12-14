-- TV screens (14 Dec 2026)
CREATE TABLE "TvScreen" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "place" TEXT NOT NULL,
    "entityId" INTEGER,
    "token" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "pages" TEXT NOT NULL DEFAULT '["welcome"]',
    "secondsPerPage" INTEGER NOT NULL DEFAULT 20,
    "dayStart" TEXT NOT NULL DEFAULT '07:00',
    "dayEnd" TEXT NOT NULL DEFAULT '19:00',
    "showMoney" BOOLEAN NOT NULL DEFAULT false,
    "managerIds" TEXT NOT NULL DEFAULT '[]',
    "lastSeenAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE UNIQUE INDEX "TvScreen_token_key" ON "TvScreen"("token");
