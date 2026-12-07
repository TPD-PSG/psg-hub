-- AlterTable
ALTER TABLE "Skill" ADD COLUMN "teamtrackId" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "Skill_teamtrackId_key" ON "Skill"("teamtrackId");


-- The Crew group's skills, as numbered in TeamTrack (Video Crew has no number in its export)
UPDATE "Skill" SET "teamtrackId" = 25 WHERE "name" = 'Crew Chief' AND "groupId" = (SELECT "id" FROM "SkillGroup" WHERE "name" = 'Crew');
UPDATE "Skill" SET "teamtrackId" = 28 WHERE "name" = 'General Crew' AND "groupId" = (SELECT "id" FROM "SkillGroup" WHERE "name" = 'Crew');
UPDATE "Skill" SET "teamtrackId" = 13 WHERE "name" = 'Stage Crew' AND "groupId" = (SELECT "id" FROM "SkillGroup" WHERE "name" = 'Crew');
UPDATE "Skill" SET "teamtrackId" = 66 WHERE "name" = 'Sound Crew' AND "groupId" = (SELECT "id" FROM "SkillGroup" WHERE "name" = 'Crew');
UPDATE "Skill" SET "teamtrackId" = 23 WHERE "name" = 'Lighting Crew' AND "groupId" = (SELECT "id" FROM "SkillGroup" WHERE "name" = 'Crew');
UPDATE "Skill" SET "teamtrackId" = 69 WHERE "name" = 'Followspot Operator' AND "groupId" = (SELECT "id" FROM "SkillGroup" WHERE "name" = 'Crew');
