import crypto from "crypto";
import { run } from "./lib.mjs";
import { readLevel, readGrades, cleanGrades, meets, groupCount, levelName } from "../lib/skillsCore.ts";
import { repairHeader, readTeamtrack } from "../lib/teamtrackImportCore.ts";

// Crew skill ratings (7 Dec 2026, like TeamTrack): one skill list in groups, ratings No → Expert per
// person (crew admins only, logged), self-grades on the sign-up form, and the TeamTrack skills export.
// Made-up people and skills only (example.test, "ZZ SK"); everything is removed at the end.
export default () => run("crew-skills", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const tag = crypto.randomBytes(3).toString("hex");
  const base = 800000 + crypto.randomInt(0, 90000); // made-up TeamTrack person numbers
  const sk = 700000 + crypto.randomInt(0, 90000); // made-up TeamTrack skill numbers

  // ── Rules ───────────────────────────────────────────────────────────────
  ok(readLevel("very good") === 3 && readLevel("Expert") === 4 && readLevel("") === 0 && readLevel(2) === 2 && readLevel("great") === null && readLevel(5) === null, "levels read from names or numbers; blank is No");
  ok(levelName(0) === "No" && levelName(4) === "Expert" && levelName(9) === "No", "level names");
  ok(meets(2, 2) && meets(4, 2) && !meets(1, 2) && !meets(null, 1) && meets(null, 0), "a shift's minimum: that level or above; not rated is No");
  ok(JSON.stringify(groupCount([1, 2, 3], { 1: 3, 2: 0 })) === JSON.stringify({ rated: 1, of: 3 }), "group count like TeamTrack's 5/7");
  const ids = new Set([1, 2, 3]);
  ok(JSON.stringify(readGrades(`{"1":2,"2":0,"9":3,"x":1,"3":"Expert"}`, ids)) === JSON.stringify({ 1: 2, 3: 4 }) && JSON.stringify(readGrades("nope")) === "{}", "stored self-grades: real skills and levels above No only");
  ok("error" in cleanGrades({ 9: 2 }, ids) && "error" in cleanGrades({ 1: "superb" }, ids) && JSON.stringify(cleanGrades({ 1: "Good", 2: 0 }, ids)) === JSON.stringify({ 1: 2 }), "grades from the form are checked");

  // TeamTrack's skills export: a row of skill numbers, then a header whose last cells have no commas
  const ID_ROW = [...Array(9).fill(""), sk + 1, sk + 2, sk + 3].map(v => `"${v}"`).join(",");
  const HEAD = `"ID","First Name","Last Name","Email","Phone","Group","Do Not Use","Last Used","Jobs Worked To Date","ZZ SK Rig ${tag}","ZZ SK Twin ${tag}","ZZ SK Twin ${tag}","ZZ SK Lamp ${tag}""Skill Notes""`;
  const person = (id, first, email, cells, notes = "", dnu = "") => [id, first, tag, email, "07700900333", "Crew", dnu, "02/07/2026", 4, ...cells, notes].map(v => `"${v}"`).join(",");
  const file = [ID_ROW, HEAD, person(base + 1, "ZZ SK Ida", `sk-ida-${tag}@example.test`, ["Good", "", "Basic", "Expert"], "Rigs at height"), person(base + 2, "ZZ SK Jon", `sk-jon-${tag}@example.test`, ["", "", "", ""], "", "Yes")].join("\n");
  ok(repairHeader(file).split("\n")[1].endsWith(`"ZZ SK Lamp ${tag}","Skill Notes"`), "TeamTrack's run-together header is repaired");
  const read = readTeamtrack(file);
  ok(read.rows?.length === 2 && read.skillCols.length === 4 && read.skillCols[0].teamtrackId === sk + 1 && read.skillCols[3].teamtrackId === null, "skills read with their TeamTrack numbers (a missing number is fine)");
  const ida = read.rows?.find(r => r.teamtrackId === base + 1);
  ok(ida && Object.values(ida.ratings).join() === "2,1,4" && ida.skillNotes === "Rigs at height" && ida.jobs === 4 && !ida.note.includes("shift"), "ratings, skill notes and jobs read; blank is No");
  ok(read.rows?.find(r => r.teamtrackId === base + 2)?.problems.some(p => p.includes("Do not use")), "TeamTrack's Do Not Use is flagged");

  // ── On the Hub ──────────────────────────────────────────────────────────
  const [, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const send = (who, path, method, body) => who(path, { method, body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });
  const madeCrew = [];
  try {
    const a = await login(admin.email), m = await login(member.email);
    let d = await json(await a("/api/crew/skills"));
    const crewGroup = d.groups?.find(g => g.name === "Crew");
    ok(crewGroup && ["Crew Chief", "General Crew", "Stage Crew", "Sound Crew", "Lighting Crew", "Video Crew", "Followspot Operator"].every(n => crewGroup.skills.some(s => s.name === n)) && crewGroup.skills.find(s => s.name === "Followspot Operator").teamtrackId === 69, "the list starts with TeamTrack's Crew group");

    // The list: only the Crew area changes it
    ok((await send(m, "/api/crew/skills", "POST", { action: "addGroup", name: `ZZ SK Group ${tag}` })).status === 403, "people without the Crew area can't change the list");
    d = await json(await send(a, "/api/crew/skills", "POST", { action: "addGroup", name: `ZZ SK Group ${tag}` }));
    const grp = d.groups?.find(g => g.name === `ZZ SK Group ${tag}`);
    ok(!!grp, "a crew admin adds a group");
    ok((await send(a, "/api/crew/skills", "POST", { action: "addGroup", name: `ZZ SK Group ${tag}` })).status === 400, "not twice");
    d = await json(await send(a, "/api/crew/skills", "POST", { action: "addSkill", groupId: grp.id, name: `ZZ SK Weld ${tag}` }));
    const weld = d.groups.find(g => g.id === grp.id).skills[0];
    ok(weld?.name === `ZZ SK Weld ${tag}`, "and a skill in it");
    await send(a, "/api/crew/skills", "POST", { action: "renameSkill", id: weld.id, name: `ZZ SK Welding ${tag}` });
    d = await json(await send(a, "/api/crew/skills", "POST", { action: "moveSkill", id: weld.id, groupId: crewGroup.id }));
    ok(d.groups.find(g => g.id === crewGroup.id).skills.some(s => s.id === weld.id && s.name === `ZZ SK Welding ${tag}`), "skills are renamed and moved between groups");
    await send(a, "/api/crew/skills", "POST", { action: "moveSkill", id: weld.id, groupId: grp.id });
    ok((await send(a, "/api/crew/skills", "POST", { action: "removeGroup", id: grp.id })).status === 400, "a group with skills can't be removed");

    // Ratings on a person
    const p = await db.crew.create({ data: { name: `ZZ SK Kim ${tag}`, discipline: "Crew", workerType: "crew", email: `sk-kim-${tag}@example.test` } });
    madeCrew.push(p.id);
    const lamp = crewGroup.skills.find(s => s.name === "Lighting Crew");
    ok((await send(m, `/api/crew/${p.id}/skill-levels`, "PUT", { skillId: lamp.id, level: 3 })).status === 403, "only crew admins change ratings");
    ok((await send(a, `/api/crew/${p.id}/skill-levels`, "PUT", { skillId: lamp.id, level: 7 })).status === 400, "only real levels");
    d = await json(await send(a, `/api/crew/${p.id}/skill-levels`, "PUT", { skillId: lamp.id, level: 3 }));
    const cg = d.groups?.find(g => g.name === "Crew");
    ok(cg?.skills.find(s => s.id === lamp.id).level === 3 && cg.count.rated === 1 && d.log[0].detail === "Lighting Crew: No → Very Good" && d.log[0].by, "a rating is saved, counted and logged with who");
    await send(a, `/api/crew/${p.id}/skill-levels`, "PUT", { skillId: lamp.id, level: 3 });
    ok((await db.crewSkillLog.count({ where: { crewId: p.id } })) === 1, "setting the same level again logs nothing");
    d = await json(await send(a, `/api/crew/${p.id}/skill-levels`, "PUT", { notes: "Good on Avo desks" }));
    ok(d.notes === "Good on Avo desks" && d.log[0].detail === "Skill notes changed", "skill notes saved and logged");
    d = await json(await a(`/api/crew/skills?levels=1`));
    ok(d.levels?.[p.id]?.[lamp.id] === 3, "the directory gets everyone's ratings for its skill filter");

    // Archiving keeps ratings
    await send(a, `/api/crew/${p.id}/skill-levels`, "PUT", { skillId: weld.id, level: 2 });
    await send(a, "/api/crew/skills", "POST", { action: "archiveSkill", id: weld.id });
    ok(!(await json(await a("/api/crew/skills"))).groups.some(g => g.skills.some(s => s.id === weld.id)), "an archived skill leaves the list");
    d = await json(await a(`/api/crew/${p.id}/skill-levels`));
    ok(d.groups.some(g => g.skills.some(s => s.id === weld.id && s.archived && s.level === 2)), "but people's ratings on it are kept");

    // Self-grades from the sign-up form
    const pub = await json(await anon("/api/crew-signup"));
    ok(pub.groups?.some(g => g.name === "Crew" && g.skills.some(s => s.name === "Lighting Crew")) && !JSON.stringify(pub).includes("teamtrackId"), "the sign-up form gets the skill list without logging in (names only)");
    const IP = `10.8.${crypto.randomInt(0, 200)}.${crypto.randomInt(0, 200)}`;
    const EMAIL = `sk-signup-${tag}@example.test`;
    const form = { name: `ZZ SK Signup ${tag}`, email: EMAIL, discipline: "Crew", agree: true, workerType: "crew" };
    const postForm = body => anon("/api/crew-signup", { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": IP }, body: JSON.stringify(body) });
    ok((await postForm({ ...form, grades: { [lamp.id]: "Brilliant" } })).status === 400, "a made-up grade is refused");
    ok((await postForm({ ...form, grades: { [lamp.id]: "Good", [crewGroup.skills[0].id]: "No" } })).status === 201, "people grade themselves when they sign up");
    const su = await db.crewSignup.findFirst({ where: { email: EMAIL } });
    ok(su && JSON.parse(su.selfGrades)[lamp.id] === 2 && Object.keys(JSON.parse(su.selfGrades)).length === 1, "their grades are kept with the sign-up (No left out)");
    await db.crewSignup.update({ where: { id: su.id }, data: { confirmedAt: new Date() } });
    const waiting = (await json(await a("/api/crew/signups"))).signups?.find(s => s.email === EMAIL);
    ok(waiting?.grades?.[0]?.skill === "Lighting Crew" && waiting.grades[0].level === "Good" && !("selfGrades" in waiting), "whoever approves sees their grades");
    d = await json(await send(a, `/api/crew/signups/${su.id}`, "POST", { action: "approve", workerType: "crew" }));
    if (d.crewId) madeCrew.push(d.crewId);
    d = await json(await a(`/api/crew/${d.crewId}/skill-levels`));
    let ls = d.groups?.find(g => g.name === "Crew")?.skills.find(s => s.id === lamp.id);
    ok(ls?.self === 2 && ls.level === 0 && d.selfWaiting === 1, "approved: their own grade shows, but isn't their rating yet");
    const newId = madeCrew[madeCrew.length - 1];
    d = await json(await send(a, `/api/crew/${newId}/skill-levels`, "PUT", { accept: true }));
    ls = d.groups.find(g => g.name === "Crew").skills.find(s => s.id === lamp.id);
    ok(ls.level === 2 && d.selfWaiting === 0 && d.log[0].detail.includes("their own grade, accepted"), "a crew admin accepts them: now it's their rating (logged)");

    // The TeamTrack skills export
    const imp = body => send(a, "/api/crew/import/teamtrack", "POST", body);
    await send(a, "/api/crew/skills", "POST", { action: "addSkill", groupId: grp.id, name: `ZZ SK Lamp ${tag}` }); // already here, no number: matched by name
    d = await json(await imp({ csv: file }));
    ok(d.summary?.skills === 4 && d.summary.skillsToAdd === 3 && d.summary.ratings === 3, "the dry run counts skills to add and ratings");
    const twins = d.skills?.filter(k => !k.skillId).map(k => k.addAs) ?? [];
    ok(twins.includes(`ZZ SK Twin ${tag} (TeamTrack ${sk + 2})`) && twins.includes(`ZZ SK Twin ${tag} (TeamTrack ${sk + 3})`) && twins.includes(`ZZ SK Rig ${tag}`), "a name TeamTrack uses twice gets its number");
    ok(!(await db.skill.findFirst({ where: { name: `ZZ SK Rig ${tag}` } })), "the dry run adds nothing");
    d = await json(await imp({ csv: file, apply: true }));
    const idaC = await db.crew.findUnique({ where: { teamtrackId: base + 1 }, include: { skillLevels: { include: { skill: true } } } });
    const jonC = await db.crew.findUnique({ where: { teamtrackId: base + 2 } });
    if (idaC) madeCrew.push(idaC.id); if (jonC) madeCrew.push(jonC.id);
    const rig = await db.skill.findFirst({ where: { name: `ZZ SK Rig ${tag}` }, include: { group: true } });
    ok(rig?.group.name === "From TeamTrack" && rig.teamtrackId === sk + 1, "new skills go in From TeamTrack, with their numbers");
    const lv = Object.fromEntries((idaC?.skillLevels ?? []).map(l => [l.skill.name, l.level]));
    ok(lv[`ZZ SK Rig ${tag}`] === 2 && lv[`ZZ SK Twin ${tag} (TeamTrack ${sk + 3})`] === 1 && lv[`ZZ SK Lamp ${tag}`] === 4 && idaC.skillNotes === "Rigs at height", "Ida's ratings and skill notes come in");
    ok((await db.crewSkillLog.findFirst({ where: { crewId: idaC?.id ?? 0 } }))?.detail === "3 ratings from the TeamTrack import", "logged as from the import");
    // A crew admin changes one; importing again keeps the Hub's
    const rigLevel = idaC.skillLevels.find(l => l.skill.name === `ZZ SK Rig ${tag}`);
    await send(a, `/api/crew/${idaC.id}/skill-levels`, "PUT", { skillId: rigLevel.skillId, level: 4 });
    d = await json(await imp({ csv: file }));
    const again = d.rows?.find(r => r.teamtrackId === base + 1);
    ok(d.summary.skillsToAdd === 0 && again?.action === "same" && again.problems.some(x => x.includes("differs")), "importing again: nothing to add, and a rating changed in the Hub is kept (and flagged)");
  } finally {
    await db.crew.deleteMany({ where: { OR: [{ id: { in: madeCrew } }, { teamtrackId: { gte: base, lte: base + 9 } }, { name: { startsWith: "ZZ SK " }, email: { endsWith: `${tag}@example.test` } }] } }).catch(() => {});
    await db.crewSignup.deleteMany({ where: { email: `sk-signup-${tag}@example.test` } }).catch(() => {});
    await db.skill.deleteMany({ where: { name: { contains: tag }, OR: [{ name: { startsWith: "ZZ SK " } }] } }).catch(() => {});
    await db.skillGroup.deleteMany({ where: { name: `ZZ SK Group ${tag}` } }).catch(() => {});
    // The From TeamTrack group only if these tests made it and it's empty now
    const g = await db.skillGroup.findUnique({ where: { name: "From TeamTrack" }, include: { _count: { select: { skills: true } } } }).catch(() => null);
    if (g && g._count.skills === 0) await db.skillGroup.delete({ where: { id: g.id } }).catch(() => {});
  }
});
