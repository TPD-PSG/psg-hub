-- Phone apps stage 3: clocking in or out pressed with no signal and sent later
ALTER TABLE "CrewClock" ADD COLUMN "inSentAt" DATETIME;
ALTER TABLE "CrewClock" ADD COLUMN "outSentAt" DATETIME;
