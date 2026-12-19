-- Events stage 3.7: a public info page per event
ALTER TABLE "EventRecord" ADD COLUMN "publicInfo" TEXT;
ALTER TABLE "EventRecord" ADD COLUMN "publicCode" TEXT;
CREATE UNIQUE INDEX "EventRecord_publicCode_key" ON "EventRecord"("publicCode");
