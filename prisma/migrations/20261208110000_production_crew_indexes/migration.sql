-- Round 4 audit: the planner and crew pages look up show crew by production and by person
CREATE INDEX "ProductionCrew_productionId_idx" ON "ProductionCrew"("productionId");
CREATE INDEX "ProductionCrew_crewId_idx" ON "ProductionCrew"("crewId");
