-- Round 4 audit (5 Dec 2026): link voters only get the confirmed invite if the organiser ticks them
ALTER TABLE "MeetingPoll" ADD COLUMN "linkInvites" TEXT NOT NULL DEFAULT '[]';
