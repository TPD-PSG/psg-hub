-- Show report alerts for every show someone can see, not only their teams (6 Dec 2026)
ALTER TABLE "User" ADD COLUMN "showReportsAll" BOOLEAN NOT NULL DEFAULT false;
