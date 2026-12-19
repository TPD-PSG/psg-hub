-- Events stage 3.2: the copy of a run sheet that phones show, as last sent
ALTER TABLE "EventRunSheet" ADD COLUMN "sentRows" TEXT;
ALTER TABLE "EventRunSheet" ADD COLUMN "sentNotes" TEXT;
ALTER TABLE "EventRunSheet" ADD COLUMN "sentCount" INTEGER NOT NULL DEFAULT 0;
