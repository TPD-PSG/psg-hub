-- 16 Dec 2026: a workshop's T&Cs on the last page of its quotes
ALTER TABLE "Entity" ADD COLUMN "quoteTerms" TEXT;
ALTER TABLE "Quote" ADD COLUMN "leaveOutTerms" BOOLEAN NOT NULL DEFAULT false;
