-- Meeting polls stage 2: confirm with a meeting link and an emailed calendar invite
ALTER TABLE "MeetingPoll" ADD COLUMN "videoLink" TEXT;
ALTER TABLE "MeetingPoll" ADD COLUMN "confirmedAt" DATETIME;
ALTER TABLE "MeetingPoll" ADD COLUMN "inviteSeq" INTEGER NOT NULL DEFAULT 0;
