-- Rentals website stage 3 (11 Dec 2026): the client's final-price link, to view and accept with no login
ALTER TABLE "RentalHire" ADD COLUMN "quoteToken" TEXT;
CREATE UNIQUE INDEX "RentalHire_quoteToken_key" ON "RentalHire"("quoteToken");
