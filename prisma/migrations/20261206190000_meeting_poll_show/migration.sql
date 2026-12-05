-- Meeting polls stage 3: a show's confirmed poll links to its meeting and schedule entry
ALTER TABLE "MeetingPoll" ADD COLUMN "meetingId" INTEGER REFERENCES "Meeting" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MeetingPoll" ADD COLUMN "eventId" INTEGER;
