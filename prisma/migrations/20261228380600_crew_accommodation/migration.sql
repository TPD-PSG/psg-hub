-- Crew booking accommodation, like TeamTrack (8 Dec 2026)
ALTER TABLE "Hotel" ADD COLUMN "postcode" TEXT;
ALTER TABLE "Hotel" ADD COLUMN "vanParking" BOOLEAN;

CREATE TABLE "CrewAccommodation" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "planId" INTEGER NOT NULL,
    "hotelId" INTEGER,
    "hotelName" TEXT NOT NULL,
    "breakfast" BOOLEAN NOT NULL DEFAULT false,
    "vanParking" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "paidBy" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CrewAccommodation_planId_fkey" FOREIGN KEY ("planId") REFERENCES "CrewPlan" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CrewAccommodation_hotelId_fkey" FOREIGN KEY ("hotelId") REFERENCES "Hotel" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "CrewAccommodation_planId_idx" ON "CrewAccommodation"("planId");
CREATE INDEX "CrewAccommodation_hotelId_idx" ON "CrewAccommodation"("hotelId");

CREATE TABLE "CrewStay" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "accommodationId" INTEGER NOT NULL,
    "pickId" INTEGER NOT NULL,
    "checkIn" DATETIME NOT NULL,
    "checkOut" DATETIME NOT NULL,
    "bookingRef" TEXT,
    "ratePerNight" REAL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CrewStay_accommodationId_fkey" FOREIGN KEY ("accommodationId") REFERENCES "CrewAccommodation" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CrewStay_pickId_fkey" FOREIGN KEY ("pickId") REFERENCES "CrewPlanPick" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "CrewStay_accommodationId_idx" ON "CrewStay"("accommodationId");
CREATE INDEX "CrewStay_pickId_idx" ON "CrewStay"("pickId");
