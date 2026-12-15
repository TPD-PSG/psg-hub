-- Apps development stage 2 (15 Dec 2026): roadmaps (Now / Next / Later) and each app's old Whiteboard link. New table and columns only.
-- AlterTable
ALTER TABLE "DevApp" ADD COLUMN "roadmapMovedAt" DATETIME;
ALTER TABLE "DevApp" ADD COLUMN "whiteboardUrl" TEXT;

-- CreateTable
CREATE TABLE "DevRoadmapItem" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "appId" INTEGER NOT NULL,
    "column" TEXT NOT NULL DEFAULT 'later',
    "title" TEXT NOT NULL,
    "note" TEXT,
    "label" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "source" TEXT NOT NULL DEFAULT 'hub',
    "createdBy" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DevRoadmapItem_appId_fkey" FOREIGN KEY ("appId") REFERENCES "DevApp" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "DevRoadmapItem_appId_column_sortOrder_idx" ON "DevRoadmapItem"("appId", "column", "sortOrder");


-- Data: each app's Whiteboard roadmap (rows only exist once the Apps pages have been opened; the starting list carries them too)
UPDATE "DevApp" SET "whiteboardUrl" = 'https://claude.ai/artifact/5XbjyErox5KBPvpAYZPRNk' WHERE "key" = 'ticketnest' AND "whiteboardUrl" IS NULL;
UPDATE "DevApp" SET "whiteboardUrl" = 'https://claude.ai/artifact/CSapMZvc4qkZ5w3GMnxXte' WHERE "key" = 'stagestruck' AND "whiteboardUrl" IS NULL;
UPDATE "DevApp" SET "whiteboardUrl" = 'https://claude.ai/artifact/Uxzo1AjGLD6oYsFGFqYkKk' WHERE "key" = 'the-foyer' AND "whiteboardUrl" IS NULL;
UPDATE "DevApp" SET "whiteboardUrl" = 'https://claude.ai/artifact/L7c9UzAMBRq6SMnjnZtjXs' WHERE "key" = 'house-seats' AND "whiteboardUrl" IS NULL;
UPDATE "DevApp" SET "whiteboardUrl" = 'https://claude.ai/artifact/FMqtbEgYN8VLi6rNS4ZHKW' WHERE "key" = 'friend-of-the-house' AND "whiteboardUrl" IS NULL;
UPDATE "DevApp" SET "whiteboardUrl" = 'https://claude.ai/artifact/HUzKERdhJ9j6goG4WB8Ygw' WHERE "key" = 'the-laminate' AND "whiteboardUrl" IS NULL;
UPDATE "DevApp" SET "whiteboardUrl" = 'https://claude.ai/artifact/E5gLQ3hMKK9Msy6HZizetE' WHERE "key" = 'crew-tent' AND "whiteboardUrl" IS NULL;
UPDATE "DevApp" SET "whiteboardUrl" = 'https://claude.ai/artifact/KKaaJvJLRfqdVCSBFQHrSC' WHERE "key" = 'fieldguide' AND "whiteboardUrl" IS NULL;
UPDATE "DevApp" SET "whiteboardUrl" = 'https://claude.ai/artifact/Pzjffegy1UJ3chAjttuACS' WHERE "key" = 'stage-door' AND "whiteboardUrl" IS NULL;
UPDATE "DevApp" SET "whiteboardUrl" = 'https://claude.ai/artifact/XPPwuAexrqDRnTnv4Zosje' WHERE "key" = 'pitch-list' AND "whiteboardUrl" IS NULL;
UPDATE "DevApp" SET "whiteboardUrl" = 'https://claude.ai/artifact/YcRuHQhwGrRT5WnTL2p1Nr' WHERE "key" = 'show-ready' AND "whiteboardUrl" IS NULL;
UPDATE "DevApp" SET "whiteboardUrl" = 'https://claude.ai/artifact/5raVh32zexubCrVStWyG45' WHERE "key" = 'bed-and-boards' AND "whiteboardUrl" IS NULL;
UPDATE "DevApp" SET "whiteboardUrl" = 'https://claude.ai/artifact/1L1L24dvr2RF28H9j4c85b' WHERE "key" = 'prep-bay' AND "whiteboardUrl" IS NULL;
UPDATE "DevApp" SET "whiteboardUrl" = 'https://claude.ai/artifact/4gUu3C5TgeTjfnSYwC7tAe' WHERE "key" = 'psg-hub' AND "whiteboardUrl" IS NULL;
UPDATE "DevApp" SET "whiteboardUrl" = 'https://claude.ai/artifact/Q2WPCxs8fcsXT8gfK5szug' WHERE "key" = 'x-over' AND "whiteboardUrl" IS NULL;
UPDATE "DevApp" SET "whiteboardUrl" = 'https://claude.ai/artifact/NTXC1dQYAyx2p2da9RGJcL' WHERE "key" = 'stagecycle' AND "whiteboardUrl" IS NULL;
UPDATE "DevApp" SET "whiteboardUrl" = 'https://claude.ai/artifact/7ZvRwVwanRdPKZBUTzM9z4' WHERE "key" = 'nightrun' AND "whiteboardUrl" IS NULL;
