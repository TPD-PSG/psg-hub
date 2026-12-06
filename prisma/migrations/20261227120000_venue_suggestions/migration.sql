-- CreateTable
CREATE TABLE "VenueSuggestion" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "venueId" INTEGER,
    "app" TEXT NOT NULL,
    "byName" TEXT NOT NULL,
    "byEmail" TEXT,
    "byCompany" TEXT,
    "changes" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "note" TEXT,
    "reviewedById" INTEGER,
    "reviewedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VenueSuggestion_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "VenueSuggestion_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "VenueSuggestion_status_id_idx" ON "VenueSuggestion"("status", "id");

-- CreateIndex
CREATE INDEX "VenueSuggestion_app_reviewedAt_idx" ON "VenueSuggestion"("app", "reviewedAt");

