-- Projections: interest rate and amount owed on a loan repayment line (14 Dec 2026)
ALTER TABLE "ProjectionLine" ADD COLUMN "loanRate" REAL;
ALTER TABLE "ProjectionLine" ADD COLUMN "loanOwed" REAL;
