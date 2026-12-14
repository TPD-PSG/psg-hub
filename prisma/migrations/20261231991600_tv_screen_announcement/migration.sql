-- TV screens stage 4 (14 Dec 2026): a typed announcement per screen
ALTER TABLE "TvScreen" ADD COLUMN "announcement" TEXT;
ALTER TABLE "TvScreen" ADD COLUMN "announcementUntil" DATETIME;
ALTER TABLE "TvScreen" ADD COLUMN "announcementBy" TEXT;
ALTER TABLE "TvScreen" ADD COLUMN "announcementAt" DATETIME;
