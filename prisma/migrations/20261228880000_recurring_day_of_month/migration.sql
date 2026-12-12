-- Repeating invoices keep their day of the month (round 5 audit, 13 Dec 2026), so one started on the
-- 31st goes back to the 31st after February instead of staying on the 28th
ALTER TABLE "RecurringInvoice" ADD COLUMN "dayOfMonth" INTEGER;
UPDATE "RecurringInvoice" SET "dayOfMonth" = CAST(substr("nextDate", 9, 2) AS INTEGER) WHERE typeof("nextDate") = 'text';
