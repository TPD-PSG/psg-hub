-- Meeting poll link voters give their email (Dec 2026): calendar invite, and the organiser sees it
ALTER TABLE "MeetingPollVote" ADD COLUMN "email" TEXT;
