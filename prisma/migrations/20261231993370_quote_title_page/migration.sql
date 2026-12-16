-- 16 Dec 2026: an optional title page on a quote PDF
ALTER TABLE "Quote" ADD COLUMN "titlePage" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Quote" ADD COLUMN "titleNote" TEXT;
