-- Production riders stage 3 (14 Dec 2026): each venue's own notes and crew calls on the show's rider.
CREATE TABLE "RiderVenue" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "riderId" INTEGER NOT NULL,
    "tourStopId" INTEGER,
    "notes" TEXT NOT NULL DEFAULT '{}',
    "crewCalls" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RiderVenue_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "ProductionRider" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RiderVenue_tourStopId_fkey" FOREIGN KEY ("tourStopId") REFERENCES "TourStop" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "RiderVenue_tourStopId_key" ON "RiderVenue"("tourStopId");
CREATE INDEX "RiderVenue_riderId_idx" ON "RiderVenue"("riderId");
