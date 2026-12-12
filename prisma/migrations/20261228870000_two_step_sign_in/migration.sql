-- Round 5 audit, step 2 (13 Dec 2026)
-- Ending sign-ins when a password changes
ALTER TABLE "User" ADD COLUMN "sessionsFrom" DATETIME;
-- Two-step sign-in for staff logins
ALTER TABLE "User" ADD COLUMN "totpSecret" TEXT;
ALTER TABLE "User" ADD COLUMN "totpPending" TEXT;
ALTER TABLE "User" ADD COLUMN "totpOnAt" DATETIME;
ALTER TABLE "User" ADD COLUMN "totpLastStep" INTEGER;
ALTER TABLE "User" ADD COLUMN "totpRecovery" TEXT;
