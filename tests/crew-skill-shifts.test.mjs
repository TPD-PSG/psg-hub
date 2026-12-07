import crypto from "crypto";
import { run } from "./lib.mjs";
import { cleanPlan } from "../lib/crewPlanCore.ts";
import { skillGapLine } from "../lib/skillsCore.ts";

// Skill ratings part B (7 Dec 2026): a crew booking role can need a skill at a level. The picker shows
// everyone's rating and puts people below it last; picking them is blocked, except by people an admin
// names, who give a reason (logged on the booking). Someone rated lower after being picked isn't sent
// the booking unless they were booked anyway. Own test data (example.test, "ZZ SS"), removed at the end.
export default () => run("crew-skill-shifts", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const tag = crypto.randomBytes(3).toString("hex");
  const cell = n => ({ count: n, call: "08:00", end: "18:00", split: null, notes: null, kit: null });

  // ── Rules ───────────────────────────────────────────────────────────────
  const raw = { days: [{ id: "d1", date: "2099-06-04", label: "" }], roles: [{ id: "r1", role: "LX", type: "crew", skillId: 5, minLevel: 3 }, { id: "r2", role: "Hand", type: "crew", skillId: 5, minLevel: 9 }, { id: "r3", role: "Any", type: "crew", skillId: "x" }], cells: {} };
  const c = cleanPlan(raw).data;
  ok(c.roles.find(r => r.id === "r1").skillId === 5 && c.roles.find(r => r.id === "r1").minLevel === 3, "a role keeps its skill and level");
  ok(c.roles.find(r => r.id === "r2").minLevel === 1 && !("skillId" in c.roles.find(r => r.id === "r3")), "a made-up level becomes Basic; a role without a real skill needs none");
  ok(skillGapLine("Lighting Crew", 1, 2) === "Lighting Crew: rated Basic, this shift needs Good or above", "the block's wording");

  // ── On the Hub ──────────────────────────────────────────────────────────
  const [, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { "Content-Type": "application/json" } });
  const made = { plans: [], crew: [] };
  const before = await db.setting.findUnique({ where: { key: "crewSkillOverriders" } });
  try {
    const a = await login(admin.email), m = await login(member.email);
    const lamp = (await db.skill.findFirst({ where: { name: "Lighting Crew", group: { name: "Crew" } } }));
    const mk = data => db.crew.create({ data: { worksFor: "psg", workerType: "crew", isFreelance: false, discipline: "Crew", ...data } }).then(x => (made.crew.push(x.id), x));
    const lee = await mk({ name: `ZZ SS Lee ${tag}`, email: `ss-lee-${tag}@example.test` });
    const mo = await mk({ name: `ZZ SS Mo ${tag}`, email: `ss-mo-${tag}@example.test` });
    const nat = await mk({ name: `ZZ SS Nat ${tag}`, email: `ss-nat-${tag}@example.test` });
    await db.crewSkillLevel.createMany({ data: [{ crewId: lee.id, skillId: lamp.id, level: 3 }, { crewId: mo.id, skillId: lamp.id, level: 1 }] });

    let r = await send(a, "/api/crew/plans", "POST", { from: "blank", name: `ZZ SS Show ${tag}`, start: "2099-06-04" });
    const id = (await json(r)).id;
    made.plans.push(id);
    const P = `/api/crew/plans/${id}`;
    const v = (await json(await a(P))).plan;
    const chief = v.content.roles[0].id, d1 = v.content.days[0].id;
    const content = { days: [{ id: d1, date: "2099-06-04", label: "" }], roles: [{ id: chief, role: "Crew Chief", type: "crew" }, { id: "ssr1", role: "LX crew", type: "crew", skillId: lamp.id, minLevel: 2 }], cells: { [`${chief}:${d1}`]: cell(1), [`ssr1:${d1}`]: cell(3) } };
    ok((await send(a, P, "PUT", { content: { ...content, roles: [...content.roles.slice(0, 1), { ...content.roles[1], skillId: 99999999 }] } })).status === 400, "a role's skill has to be on the list");
    ok((await send(a, P, "PUT", { content })).status === 200, "a role needs Lighting Crew, Good or above");
    ok((await json(await a(P))).plan.content.roles.find(x => x.id === "ssr1").minLevel === 2, "and it's saved");

    // The picker
    const d = await json(await a(`${P}/candidates?roleId=ssr1`));
    const cand = n => d.people.find(x => x.name === n);
    ok(d.needs?.skill === "Lighting Crew" && d.needs.min === 2, "the picker says what the role needs");
    ok(cand(`ZZ SS Lee ${tag}`)?.skill?.ok && cand(`ZZ SS Lee ${tag}`).skill.level === 3 && cand(`ZZ SS Mo ${tag}`)?.skill?.ok === false && cand(`ZZ SS Nat ${tag}`)?.skill?.level === 0, "everyone's rating on it: Lee Very Good, Mo Basic, Nat not rated");
    ok(d.people.findIndex(x => x.id === lee.id) < d.people.findIndex(x => x.id === mo.id), "people below the level come last");

    // Picking: blocked below the level unless named, with a reason
    await db.setting.upsert({ where: { key: "crewSkillOverriders" }, update: { value: "[]" }, create: { key: "crewSkillOverriders", value: "[]" } });
    r = await send(a, `${P}/people`, "POST", { roleId: "ssr1", crewId: mo.id, overrideSkill: true, reason: "short of people" });
    let body = await json(r);
    ok(r.status === 403 && body.skillBlock && body.error.includes("rated Basic") && body.error.includes("Nobody is named"), "someone below the level can't be picked, even with a reason, by someone not named");
    r = await send(a, `${P}/people`, "POST", { roleId: "ssr1", crewId: lee.id });
    ok(r.status === 201, "someone at or above the level is picked as normal");
    ok((await send(m, "/api/crew/skill-overriders", "PUT", { userIds: [admin.id] })).status === 403, "only admins name who can book below level");
    ok((await send(a, "/api/crew/skill-overriders", "PUT", { userIds: [member.id] })).status === 400, "only staff with the Crew area can be named");
    const ov = await json(await send(a, "/api/crew/skill-overriders", "PUT", { userIds: [admin.id] }));
    ok(ov.named?.some(x => x.id === admin.id), "an admin names who can");
    r = await send(a, `${P}/people`, "POST", { roleId: "ssr1", crewId: mo.id });
    body = await json(r);
    ok(r.status === 409 && body.canOverride && body.error.includes("give a reason"), "a named person is asked for a reason first");
    ok((await send(a, `${P}/people`, "POST", { roleId: "ssr1", crewId: mo.id, overrideSkill: true, reason: "  " })).status === 409, "a blank reason won't do");
    r = await send(a, `${P}/people`, "POST", { roleId: "ssr1", crewId: mo.id, overrideSkill: true, reason: "Shadowing Lee" });
    body = await json(r);
    ok(r.status === 201 && body.overrides?.some(o => o.name === `ZZ SS Mo ${tag}` && o.warnings.some(w => w.startsWith("Skill: Lighting Crew: rated Basic")) && o.reason === "Shadowing Lee" && o.by), "then they're booked, and it's logged on the booking with who and why");

    // Sending: rated lower since being picked → held back (unless booked anyway)
    await db.crewSkillLevel.update({ where: { crewId_skillId: { crewId: lee.id, skillId: lamp.id } }, data: { level: 1 } });
    const picks = (await json(await a(`${P}/people`))).picks.filter(k => k.roleId === "ssr1");
    r = await send(a, `${P}/send`, "POST", { as: "pencil", pickIds: picks.map(k => k.id) });
    body = await json(r);
    ok(r.status === 200 && body.belowLevel?.includes(`ZZ SS Lee ${tag}`) && !body.belowLevel.includes(`ZZ SS Mo ${tag}`) && body.sent.length === 1, "Lee (now Basic) isn't sent it; Mo (booked anyway) is");

    // A role with no skill is open to everyone, as before
    await send(a, P, "PUT", { content: { ...content, roles: [content.roles[0], { id: "ssr1", role: "LX crew", type: "crew" }] } });
    ok((await send(a, `${P}/people`, "POST", { roleId: "ssr1", crewId: nat.id })).status === 201, "without a skill, anyone can be picked");
  } finally {
    await db.crewPlan.deleteMany({ where: { OR: [{ id: { in: made.plans.filter(Boolean) } }, { name: `ZZ SS Show ${tag}` }] } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    if (before) await db.setting.update({ where: { key: "crewSkillOverriders" }, data: { value: before.value } }).catch(() => {});
    else await db.setting.deleteMany({ where: { key: "crewSkillOverriders" } }).catch(() => {});
  }
});
