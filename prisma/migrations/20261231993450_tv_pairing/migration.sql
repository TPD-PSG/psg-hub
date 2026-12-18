-- 18 Dec 2026 (Toby: "make the links easier to type"): a TV opens hub…/tv and shows a short code; an admin or the
-- screen's named person types the code in the Hub, and the TV is sent its own screen link
CREATE TABLE "TvPairing" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "code" TEXT NOT NULL,
    "device" TEXT NOT NULL,
    "screenId" INTEGER,
    "expiresAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TvPairing_screenId_fkey" FOREIGN KEY ("screenId") REFERENCES "TvScreen" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "TvPairing_code_key" ON "TvPairing"("code");
CREATE UNIQUE INDEX "TvPairing_device_key" ON "TvPairing"("device");
