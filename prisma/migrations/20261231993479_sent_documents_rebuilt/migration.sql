-- 19 Dec 2026: copies filled in afterwards from the Hub's records (before copies were kept)
ALTER TABLE "SentDocument" ADD COLUMN "rebuilt" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SentDocument" ADD COLUMN "sourceKey" TEXT;
CREATE UNIQUE INDEX "SentDocument_sourceKey_key" ON "SentDocument"("sourceKey");
