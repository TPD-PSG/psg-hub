-- Production riders stage 5 (14 Dec 2026): a venue's answers to the rider's sections, given on the link.
CREATE TABLE "RiderReply" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "riderVenueId" INTEGER NOT NULL,
    "sectionId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "text" TEXT,
    "name" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "seenAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RiderReply_riderVenueId_fkey" FOREIGN KEY ("riderVenueId") REFERENCES "RiderVenue" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "RiderReply_riderVenueId_sectionId_idx" ON "RiderReply"("riderVenueId", "sectionId");
