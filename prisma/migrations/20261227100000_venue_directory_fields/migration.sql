-- AlterTable
ALTER TABLE "VenueDropOff" ADD COLUMN "bays" INTEGER;
ALTER TABLE "VenueDropOff" ADD COLUMN "curfew" TEXT;
ALTER TABLE "VenueDropOff" ADD COLUMN "dockHeightMm" INTEGER;
ALTER TABLE "VenueDropOff" ADD COLUMN "dockType" TEXT;
ALTER TABLE "VenueDropOff" ADD COLUMN "doorHeightMm" INTEGER;
ALTER TABLE "VenueDropOff" ADD COLUMN "doorWidthMm" INTEGER;
ALTER TABLE "VenueDropOff" ADD COLUMN "lengthLimitMm" INTEGER;
ALTER TABLE "VenueDropOff" ADD COLUMN "liftDoorHeightMm" INTEGER;
ALTER TABLE "VenueDropOff" ADD COLUMN "liftDoorWidthMm" INTEGER;
ALTER TABLE "VenueDropOff" ADD COLUMN "liftFloorDepthMm" INTEGER;
ALTER TABLE "VenueDropOff" ADD COLUMN "liftFloorWidthMm" INTEGER;
ALTER TABLE "VenueDropOff" ADD COLUMN "liftLimitKg" INTEGER;
ALTER TABLE "VenueDropOff" ADD COLUMN "parkingW3w" TEXT;
ALTER TABLE "VenueDropOff" ADD COLUMN "permits" TEXT;
ALTER TABLE "VenueDropOff" ADD COLUMN "pushDistanceMm" INTEGER;
ALTER TABLE "VenueDropOff" ADD COLUMN "stageDoorW3w" TEXT;
ALTER TABLE "VenueDropOff" ADD COLUMN "stageLevel" TEXT;
ALTER TABLE "VenueDropOff" ADD COLUMN "weightLimitKg" INTEGER;

-- CreateTable
CREATE TABLE "VenueDetail" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "venueId" INTEGER NOT NULL,
    "stageType" TEXT,
    "stageWidthMm" INTEGER,
    "stageDepthMm" INTEGER,
    "settingLineDepthMm" INTEGER,
    "prosWidthMm" INTEGER,
    "prosHeightMm" INTEGER,
    "wingLeftMm" INTEGER,
    "wingRightMm" INTEGER,
    "gridHeightMm" INTEGER,
    "flyTowerHeightMm" INTEGER,
    "rake" BOOLEAN,
    "rakeRatio" TEXT,
    "floorSurface" TEXT,
    "floorScrewOk" BOOLEAN,
    "floorLoad" TEXT,
    "pit" TEXT,
    "crossover" TEXT,
    "flyingSystem" TEXT,
    "flyBars" INTEGER,
    "flyBarLengthMm" INTEGER,
    "flyBarSpacingMm" INTEGER,
    "flyBarLimitKg" INTEGER,
    "power" TEXT,
    "principalRooms" INTEGER,
    "chorusRooms" INTEGER,
    "showers" INTEGER,
    "quickChange" TEXT,
    "wardrobeLocation" TEXT,
    "washers" INTEGER,
    "dryers" INTEGER,
    "irons" INTEGER,
    "rails" INTEGER,
    "greenRoom" TEXT,
    "bandRoom" TEXT,
    "productionOffice" TEXT,
    "smOffice" TEXT,
    "wifi" TEXT,
    "stageDoorAddress" TEXT,
    "stageDoorPhone" TEXT,
    "accessRoutes" TEXT,
    "localArea" TEXT,
    "companyParking" TEXT,
    "firstAid" TEXT,
    "fireExits" TEXT,
    "evacuation" TEXT,
    "riskAssessment" TEXT,
    "venueRules" TEXT,
    "greenTariff" BOOLEAN,
    "energySupplier" TEXT,
    "recycling" TEXT,
    "nearestStation" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "VenueDetail_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "VenueDressingRoom" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "venueId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "floor" TEXT,
    "side" TEXT,
    "capacity" INTEGER,
    "shower" BOOLEAN,
    "toilet" BOOLEAN,
    "sink" BOOLEAN,
    "stepFree" BOOLEAN,
    "toStage" TEXT,
    "notes" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "VenueDressingRoom_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Venue" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "city" TEXT,
    "address" TEXT,
    "postcode" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "website" TEXT,
    "capacity" INTEGER,
    "techNotes" TEXT,
    "techSpecs" TEXT,
    "techSpecFile" TEXT,
    "techSpecFileKey" TEXT,
    "techSpecName" TEXT,
    "techSpecMime" TEXT,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "aliases" TEXT,
    "operator" TEXT,
    "country" TEXT NOT NULL DEFAULT 'GB',
    "techSpecDate" DATETIME,
    "checkedAt" TEXT
);
INSERT INTO "new_Venue" ("address", "capacity", "city", "createdAt", "email", "id", "name", "notes", "phone", "postcode", "techNotes", "techSpecFile", "techSpecFileKey", "techSpecMime", "techSpecName", "techSpecs", "type", "updatedAt", "website") SELECT "address", "capacity", "city", "createdAt", "email", "id", "name", "notes", "phone", "postcode", "techNotes", "techSpecFile", "techSpecFileKey", "techSpecMime", "techSpecName", "techSpecs", "type", "updatedAt", "website" FROM "Venue";
DROP TABLE "Venue";
ALTER TABLE "new_Venue" RENAME TO "Venue";
CREATE INDEX "Venue_updatedAt_idx" ON "Venue"("updatedAt");
CREATE TABLE "new_VenueDocument" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "venueId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "file" TEXT NOT NULL,
    "fileKey" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'other',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VenueDocument_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_VenueDocument" ("createdAt", "file", "fileKey", "id", "mime", "name", "venueId") SELECT "createdAt", "file", "fileKey", "id", "mime", "name", "venueId" FROM "VenueDocument";
DROP TABLE "VenueDocument";
ALTER TABLE "new_VenueDocument" RENAME TO "VenueDocument";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "VenueDetail_venueId_key" ON "VenueDetail"("venueId");

-- CreateIndex
CREATE INDEX "VenueDressingRoom_venueId_position_idx" ON "VenueDressingRoom"("venueId", "position");

