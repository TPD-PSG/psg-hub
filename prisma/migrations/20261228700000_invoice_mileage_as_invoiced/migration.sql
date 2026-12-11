-- 11 Dec 2026 (Toby): a freelancer is paid the mileage they invoiced (the client is still charged at the
-- Hub's rate, from miles × mileRate). Claims already made from invoice lines were priced at the Hub's
-- rate: set each to the amount on its invoice line. Claims already paid on a self-bill are left alone.
UPDATE "CrewExpense"
SET "amount" = (
  SELECT CAST(json_extract(j.value, '$.amount') AS REAL)
  FROM "EmailedInvoice" ei, json_each(ei."expenseLines") j
  WHERE ei."id" = "CrewExpense"."crewInvoiceId"
    AND CAST(json_extract(j.value, '$.addedId') AS INTEGER) = "CrewExpense"."id"
    AND json_extract(j.value, '$.amount') IS NOT NULL
  LIMIT 1
)
WHERE "source" = 'invoice' AND "kind" = 'mileage' AND "selfBillId" IS NULL AND "crewInvoiceId" IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM "EmailedInvoice" ei, json_each(ei."expenseLines") j
    WHERE ei."id" = "CrewExpense"."crewInvoiceId"
      AND CAST(json_extract(j.value, '$.addedId') AS INTEGER) = "CrewExpense"."id"
      AND json_extract(j.value, '$.amount') IS NOT NULL
      AND ABS(CAST(json_extract(j.value, '$.amount') AS REAL) - "CrewExpense"."amount") >= 0.005
  );
