-- Sub-tasks (14 Dec 2026): a task inside a task
ALTER TABLE "Task" ADD COLUMN "parentId" INTEGER REFERENCES "Task" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "Task_parentId_idx" ON "Task"("parentId");
