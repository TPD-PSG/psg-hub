-- A notification someone turned off in the Hub is kept but hidden (1 Dec 2026)
ALTER TABLE "Notification" ADD COLUMN "hidden" BOOLEAN NOT NULL DEFAULT false;
