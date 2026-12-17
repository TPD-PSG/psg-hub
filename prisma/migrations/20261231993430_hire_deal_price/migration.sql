-- Deal price on a hire (17 Dec 2026): the price before VAT agreed for the whole hire, in place of the worked-out total
ALTER TABLE "RentalHire" ADD COLUMN "dealPrice" REAL;
