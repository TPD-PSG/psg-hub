-- Advancing checklist per tour stop, and for a show's one venue (14 Dec 2026)
ALTER TABLE "TourStop" ADD COLUMN "advancingChecklist" TEXT;
ALTER TABLE "Production" ADD COLUMN "advancingChecklist" TEXT;
