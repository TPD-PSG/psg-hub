-- Venue fit check part 3: known problems at a venue, flagged on every tour going there
CREATE TABLE "VenueFitNote" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "venueId" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VenueFitNote_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "VenueFitNote_venueId_idx" ON "VenueFitNote"("venueId");
