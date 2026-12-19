-- Events stage 3.5: the Met Office forecast for the event's place, and a postcode for open sites with no venue
ALTER TABLE "EventRecord" ADD COLUMN "weather" TEXT;
ALTER TABLE "EventRecord" ADD COLUMN "weatherPostcode" TEXT;
