-- Three-show days and show times (15 Dec 2026): a second matinee row, show times by weekday,
-- and a time on one-off date changes. Columns only; nothing existing changes.
ALTER TABLE "PerformanceSchedule" ADD COLUMN "matinee2Pattern" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "PerformanceSchedule" ADD COLUMN "showTimes" TEXT;
ALTER TABLE "PerformanceDateOverride" ADD COLUMN "time" TEXT;
