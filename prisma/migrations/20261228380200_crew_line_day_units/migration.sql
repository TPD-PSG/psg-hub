-- Crew lines on quotes: days charged for each day worked (0.5, 1.5…) and what the crew are doing (8 Dec 2026)
ALTER TABLE "RentalHireCharge" ADD COLUMN "crewDayUnits" REAL;
ALTER TABLE "RentalHireCharge" ADD COLUMN "crewActivity" TEXT;
