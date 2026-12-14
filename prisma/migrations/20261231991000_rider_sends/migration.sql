-- Production riders stage 4 (14 Dec 2026): sending a venue its rider, with a no-login link.
ALTER TABLE "RiderVenue" ADD COLUMN "token" TEXT;
ALTER TABLE "RiderVenue" ADD COLUMN "sentAt" DATETIME;
ALTER TABLE "RiderVenue" ADD COLUMN "sentVersion" INTEGER;
ALTER TABLE "RiderVenue" ADD COLUMN "viewedAt" DATETIME;
CREATE UNIQUE INDEX "RiderVenue_token_key" ON "RiderVenue"("token");
CREATE TABLE "RiderSend" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "riderVenueId" INTEGER NOT NULL,
    "version" INTEGER NOT NULL,
    "sentByName" TEXT,
    "recipients" TEXT NOT NULL,
    "failed" TEXT,
    "sentAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RiderSend_riderVenueId_fkey" FOREIGN KEY ("riderVenueId") REFERENCES "RiderVenue" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "RiderSend_riderVenueId_sentAt_idx" ON "RiderSend"("riderVenueId", "sentAt");
