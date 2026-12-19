-- Events stage 2.6: enquiries (website and team) with their draft quotes, and venue holds
CREATE TABLE "EventEnquiry" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "source" TEXT NOT NULL DEFAULT 'team',
    "leadId" INTEGER,
    "quoteId" INTEGER,
    "eventRecordId" INTEGER,
    "name" TEXT NOT NULL,
    "organisation" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "eventType" TEXT,
    "eventDate" DATETIME,
    "whenText" TEXT,
    "guests" INTEGER,
    "message" TEXT,
    "seenAt" DATETIME,
    "closedAt" DATETIME,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE UNIQUE INDEX "EventEnquiry_leadId_key" ON "EventEnquiry"("leadId");
CREATE UNIQUE INDEX "EventEnquiry_quoteId_key" ON "EventEnquiry"("quoteId");
CREATE INDEX "EventEnquiry_createdAt_idx" ON "EventEnquiry"("createdAt");
CREATE TABLE "EventVenueHold" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "venueId" INTEGER,
    "venueName" TEXT NOT NULL,
    "forWhat" TEXT NOT NULL,
    "enquiryId" INTEGER,
    "eventRecordId" INTEGER,
    "heldDate" DATETIME,
    "expiresAt" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'held',
    "notes" TEXT,
    "remindedAt" DATETIME,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE INDEX "EventVenueHold_status_expiresAt_idx" ON "EventVenueHold"("status", "expiresAt");
