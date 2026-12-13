-- Tasks from a client's notes (13 Dec 2026): the client a task is for, and the note it came from.
ALTER TABLE "Task" ADD COLUMN "clientId" INTEGER REFERENCES "Client" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Task" ADD COLUMN "clientNoteId" INTEGER REFERENCES "ClientNote" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Task_clientId_idx" ON "Task"("clientId");
