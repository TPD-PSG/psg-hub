-- Rentals website stage 2 (11 Dec 2026): baskets sent from the website arrive as quotes
ALTER TABLE "RentalHire" ADD COLUMN "source" TEXT;
ALTER TABLE "RentalHire" ADD COLUMN "contactPhone" TEXT;
ALTER TABLE "RentalHire" ADD COLUMN "offersOptIn" BOOLEAN NOT NULL DEFAULT false;
