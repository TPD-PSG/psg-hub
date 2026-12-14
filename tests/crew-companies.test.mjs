import { run } from "./lib.mjs";
import { companiesByCrew } from "../lib/crewCompaniesCore.ts";

// Crew: which PSG companies have used each person (14 Dec 2026)
export default () => run("crew-companies", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, , , admin] = users;
  const names = new Map([[1, { name: "PSG", color: null }], [2, { name: "TWS", color: "#f00" }]]);
  const m = companiesByCrew([
    { crewId: 7, entityId: 2, at: new Date("2026-03-01") }, { crewId: 7, entityId: 1, at: new Date("2026-01-01") },
    { crewId: 7, entityId: 2, at: new Date("2026-06-01") }, { crewId: 7, entityId: null, at: null }, { crewId: 7, entityId: 9, at: null },
  ], names).get(7);
  ok(m.length === 2 && m[0].name === "TWS" && m[0].times === 2 && m[0].last.startsWith("2026-06-01") && m[1].times === 1, "each company once, most used first, with the latest; unknown companies left out");
  const tag = Date.now().toString(36).slice(-5);
  const made = {};
  try {
    made.e = await db.entity.create({ data: { name: `ZZ Crew Co ${tag}`, shortName: `ZZC${tag}`, slug: `zz-crew-co-${tag}` } });
    made.crew = await db.crew.create({ data: { name: `ZZ Booked Crew ${tag}`, discipline: "Stage crew", workerType: "crew", worksFor: "psg" } });
    made.prod = await db.production.create({ data: { name: `ZZ Crew Co Show ${tag}`, type: "play", status: "planning", entityId: made.e.id, startDate: new Date("2026-11-02") } });
    await db.productionCrew.create({ data: { crewId: made.crew.id, productionId: made.prod.id } });
    made.plan = await db.crewPlan.create({ data: { name: `ZZ Crew Co plan ${tag}`, status: "confirmed", entityId: made.e.id } });
    await db.crewPlanPick.create({ data: { planId: made.plan.id, roleId: "r1", crewId: made.crew.id, status: "confirmed", token: `zz-cc-${tag}` } });
    await db.crewPlanPick.create({ data: { planId: made.plan.id, roleId: "r2", crewId: made.crew.id, status: "quote", token: `zz-cc2-${tag}` } });
    const a = await login(admin.email), f = await login(freelancer.email);
    const j = await (await a("/api/crew/companies")).json();
    const row = j.byCrew?.[made.crew.id];
    ok(row?.length === 1 && row[0].entityId === made.e.id && row[0].times === 2, "a confirmed booking and a show place both count; a quote doesn't");
    ok((await f("/api/crew/companies")).status === 403, "freelancers can't see it");
  } catch (e) { ok(false, `threw: ${e instanceof Error ? e.stack : e}`); }
  finally {
    if (made.plan) await db.crewPlan.delete({ where: { id: made.plan.id } }).catch(() => {});
    if (made.prod) await db.production.delete({ where: { id: made.prod.id } }).catch(() => {});
    if (made.crew) await db.crew.delete({ where: { id: made.crew.id } }).catch(() => {});
    if (made.e) await db.entity.delete({ where: { id: made.e.id } }).catch(() => {});
  }
});
