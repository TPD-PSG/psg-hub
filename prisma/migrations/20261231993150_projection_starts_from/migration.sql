-- Finance › Projections (16 Dec 2026): a projection can start part-way through its year.
ALTER TABLE "Projection" ADD COLUMN "startsFrom" DATETIME;

-- Toby: the current 2026/27 projections (year to 31 March 2027) start on 1 December 2026.
UPDATE "Projection" SET "startsFrom" = 1796083200000 WHERE "yearEnd" = 1806451200000 OR "yearEnd" = '2027-03-31T00:00:00.000+00:00' OR "yearEnd" = '2027-03-31 00:00:00';
