-- 13 Dec 2026: a client's billing contact (gets invoices and statements too), and a credit limit (a warning
-- when they owe more).
ALTER TABLE "Contact" ADD COLUMN "billing" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Client" ADD COLUMN "creditLimit" REAL;
