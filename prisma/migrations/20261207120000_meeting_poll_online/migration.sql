-- Meeting polls stage 5: the Teams or Zoom meeting the Hub made for a confirmed poll
ALTER TABLE "MeetingPoll" ADD COLUMN "onlineProvider" TEXT;
ALTER TABLE "MeetingPoll" ADD COLUMN "onlineId" TEXT;
ALTER TABLE "MeetingPoll" ADD COLUMN "onlineHost" TEXT;
