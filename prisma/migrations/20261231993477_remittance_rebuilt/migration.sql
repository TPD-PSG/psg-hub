-- 18 Dec 2026: copies made afterwards from the run, for remittances sent before copies were kept
ALTER TABLE "RemittanceCopy" ADD COLUMN "rebuilt" BOOLEAN NOT NULL DEFAULT false;
