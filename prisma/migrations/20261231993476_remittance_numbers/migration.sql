-- 18 Dec 2026: remittance numbers ("RA-PSG-0437"), one per supplier per run, numbered per company
ALTER TABLE "RemittanceCopy" ADD COLUMN "number" TEXT;
