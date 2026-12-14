-- Repeating tasks (14 Dec 2026)
ALTER TABLE "Task" ADD COLUMN "repeat" TEXT;
ALTER TABLE "Task" ADD COLUMN "repeatedId" INTEGER;
