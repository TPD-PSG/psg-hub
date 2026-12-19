-- Events stage 1.5: countdown checklist templates and each event's checklist
CREATE TABLE "EventChecklistTemplate" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "eventType" TEXT,
    "items" TEXT NOT NULL DEFAULT '[]',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE "EventChecklistItem" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "eventRecordId" INTEGER NOT NULL,
    "weeks" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "who" TEXT,
    "dueDate" DATETIME,
    "doneAt" DATETIME,
    "doneById" INTEGER,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "EventChecklistItem_eventRecordId_fkey" FOREIGN KEY ("eventRecordId") REFERENCES "EventRecord" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "EventChecklistItem_eventRecordId_idx" ON "EventChecklistItem"("eventRecordId");

-- Two starting templates, to change in Set up › Templates
INSERT INTO "EventChecklistTemplate" ("name", "eventType", "items", "updatedAt") VALUES ('Outdoor template', 'outdoor', '[{"weeks": 26, "title": "Site booked, licence applied", "who": "Events lead"}, {"weeks": 18, "title": "SAG meeting 1", "who": "Events lead"}, {"weeks": 12, "title": "Final site plan to client", "who": "Site manager"}, {"weeks": 10, "title": "Road closure order in", "who": "Events lead"}, {"weeks": 8, "title": "All suppliers booked, POs raised", "who": "PM"}, {"weeks": 6, "title": "Crew booked", "who": "PM"}, {"weeks": 2, "title": "Sign-off pack to SAG", "who": "Head of H&S"}, {"weeks": 1, "title": "Run sheets to phones", "who": "Site manager"}]', CURRENT_TIMESTAMP);
INSERT INTO "EventChecklistTemplate" ("name", "eventType", "items", "updatedAt") VALUES ('Standard template', NULL, '[{"weeks": 16, "title": "Venue confirmed, contract signed", "who": "Events lead"}, {"weeks": 12, "title": "Budget agreed with the client", "who": "Events lead"}, {"weeks": 8, "title": "All suppliers booked, POs raised", "who": "PM"}, {"weeks": 6, "title": "Crew booked", "who": "PM"}, {"weeks": 4, "title": "Risk assessments and method statements done", "who": "PM"}, {"weeks": 2, "title": "Final numbers and run sheet to the client", "who": "Events lead"}, {"weeks": 1, "title": "Run sheets to phones", "who": "PM"}]', CURRENT_TIMESTAMP);
