-- TWS freelancer form (10 Dec 2026): which form a sign-up came from, and the workshop answers
ALTER TABLE "CrewSignup" ADD COLUMN "form" TEXT NOT NULL DEFAULT 'psg';
ALTER TABLE "CrewSignup" ADD COLUMN "twsDetails" TEXT NOT NULL DEFAULT '{}';
