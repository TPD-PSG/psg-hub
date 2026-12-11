-- Rentals website stage 5: which Friday email sends went to past hirers (for the footer line)
ALTER TABLE "RentalEmailSend" ADD COLUMN "hired" BOOLEAN NOT NULL DEFAULT false;
