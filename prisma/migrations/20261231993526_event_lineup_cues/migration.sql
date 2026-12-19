-- Events stage 3.1b: line-up, cue sheet and stand artwork, by event type
ALTER TABLE "EventRecord" ADD COLUMN "lineup" TEXT;
ALTER TABLE "EventRecord" ADD COLUMN "cues" TEXT;
ALTER TABLE "EventRecord" ADD COLUMN "artwork" TEXT;
