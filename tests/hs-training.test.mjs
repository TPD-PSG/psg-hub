import crypto from "crypto";
import { run } from "./lib.mjs";
import { bestTicket, cellState, cleanTypeInput, crewCompanies, goodUntil, ticketGapLine, typesFor } from "../lib/hsTrainingCore.ts";

// Group Health & Safety, stage 4 (10 Dec 2026): training and tickets. The matrix (people × ticket types,
// from crew records and staff tickets, nothing copied), what needs a ticket (a skill, or everyone at a
// company), and a crew booking role whose skill needs a ticket: missing, or running out before the last
// day booked, blocks the pick (no override) and holds back sending. Own test data ("ZZ HT"), removed at the end.
export default () => run("hs-training", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const tag = crypto.randomBytes(3).toString("hex");

  // ── Rules ───────────────────────────────────────────────────────────────
  const types = [{ id: 1, name: "IPAF", kinds: "ipaf", words: "mewp" }, { id: 2, name: "Telehandler", kinds: "", words: "telehandler, a17" }];
  ok(typesFor({ kind: "ipaf", title: "IPAF 3a 3b" }, types).join() === "1", "a crew ticket counts by its kind");
  ok(typesFor({ kind: "other", title: "CPCS A17 Telehandler" }, types).join() === "2", "or by a word in its title (case ignored)");
  ok(typesFor({ kind: "other", title: "Harness" }, types).length === 0, "and counts as nothing otherwise");
  const now = new Date("2099-03-01T10:00:00Z");
  ok(cellState({ expiresAt: "2099-12-01T00:00:00Z" }, false, now) === "ok" && cellState({ expiresAt: null }, true, now) === "ok", "in date, or no expiry: ✓");
  ok(cellState({ expiresAt: "2099-04-15T00:00:00Z" }, false, now) === "expiring", "running out within 60 days: Exp.");
  ok(cellState({ expiresAt: "2099-02-28T00:00:00Z" }, false, now) === "expired" && cellState({ expiresAt: "2099-02-28T00:00:00Z" }, true, now) === "need", "run out: Expired, or Need when it's needed");
  ok(cellState({ expiresAt: "2099-03-01T00:00:00Z" }, true, now) === "expiring", "good for the whole of its expiry day");
  ok(cellState(null, true, now) === "need" && cellState(null, false, now) === "none", "missing: Need when needed, – otherwise");
  ok(bestTicket([{ expiresAt: "2099-01-01" }, { expiresAt: null }, { expiresAt: "2099-06-01" }]).expiresAt === null, "the best ticket wins (no expiry beats any date)");
  ok(goodUntil([{ expiresAt: "2099-06-04T00:00:00Z" }], "2099-06-04") && !goodUntil([{ expiresAt: "2099-06-03T00:00:00Z" }], "2099-06-04") && !goodUntil([], "2099-06-04"), "booking: good up to and including the last day booked");
  ok(ticketGapLine("Lee", "Telehandler op", [{ name: "Telehandler", ranOut: null }, { name: "IPAF", ranOut: "3 Jun 2099" }]) === "Lee has no in-date Telehandler and IPAF (runs out 3 Jun 2099) ticket for the days booked, and Telehandler op needs them", "the block's wording");
  ok(crewCompanies("psg").join() === "REN" && crewCompanies("both").join() === "REN,TWS" && crewCompanies("tws").join() === "TWS", "crew are Rentals & Crew, TWS or both, from who they work for");
  ok("error" in cleanTypeInput({ name: " " }) && cleanTypeInput({ name: "Harness", words: "Harness,  fall arrest ," }).words === "harness, fall arrest", "a type needs a name; its words are tidied");

  // ── On the Hub ──────────────────────────────────────────────────────────
  const [, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const made = { plans: [], crew: [], types: [], group: null };
  try {
    const a = await login(admin.email), m = await login(member.email);
    const group = await db.skillGroup.create({ data: { name: `ZZ HT ${tag}` } });
    made.group = group.id;
    const skill = await db.skill.create({ data: { groupId: group.id, name: `ZZ HT Telehandler op ${tag}` } });

    // Ticket types: only admins and group leads change them
    ok((await send(m, "/api/hs/training/types", "POST", { name: `ZZ HT Harness ${tag}` })).status === 403, "a member who isn't an H&S lead can't add a ticket type");
    let r = await send(a, "/api/hs/training/types", "POST", { name: `ZZ HT Lift ${tag}`, words: `zzlift${tag}` });
    const lift = (await json(r)).id;
    made.types.push(lift);
    ok(r.status === 201, "an admin adds a ticket type");
    ok((await send(a, "/api/hs/training/types", "POST", { name: `ZZ HT Lift ${tag}` })).status === 409, "names are unique");

    // A crew member (Rentals & Crew) rated on the skill, and one with no rating
    const mk = data => db.crew.create({ data: { worksFor: "psg", workerType: "crew", isFreelance: false, discipline: "Crew", ...data } }).then(x => (made.crew.push(x.id), x));
    const lee = await mk({ name: `ZZ HT Lee ${tag}`, email: `ht-lee-${tag}@example.test` });
    const mo = await mk({ name: `ZZ HT Mo ${tag}`, email: `ht-mo-${tag}@example.test`, worksFor: "tws" });
    await db.crewSkillLevel.create({ data: { crewId: lee.id, skillId: skill.id, level: 3 } });

    // What needs it
    ok((await send(m, "/api/hs/training/needs", "POST", { typeId: lift, skillId: skill.id })).status === 403, "a member can't set what needs a ticket");
    ok((await send(a, "/api/hs/training/needs", "POST", { typeId: lift })).status === 400, "a need names a skill or a company");
    r = await send(a, "/api/hs/training/needs", "POST", { typeId: lift, skillId: skill.id });
    ok(r.status === 201, "an admin says the skill needs the ticket");
    ok((await send(a, "/api/hs/training/needs", "POST", { typeId: lift, skillId: skill.id })).status === 409, "set once");

    // The matrix
    let d = await json(await m("/api/hs/training"));
    const row = (dd, n) => dd.people.find(p => p.name === n);
    ok(d.types.some(t => t.id === lift) && row(d, `ZZ HT Lee ${tag}`) && row(d, `ZZ HT Mo ${tag}`), "every staff member sees the matrix, with crew directory people on it");
    ok(row(d, `ZZ HT Lee ${tag}`).companies.join() === "REN" && row(d, `ZZ HT Mo ${tag}`).companies.join() === "TWS", "each under their company");
    ok(row(d, `ZZ HT Lee ${tag}`).cells[lift].state === "need" && row(d, `ZZ HT Mo ${tag}`).cells[lift].state === "none", "Lee (rated on the skill) shows Need; Mo (not rated) doesn't");
    ok(d.people.some(p => p.kind === "user" && p.id === member.id && p.companies.includes("PSG")), "staff logins are on it too, under PSG");
    ok(d.me.edit === false && (await json(await a("/api/hs/training"))).me.edit === true, "only admins and leads get the edit controls");

    // A crew booking whose role names the skill
    r = await send(a, "/api/crew/plans", "POST", { from: "blank", name: `ZZ HT Show ${tag}`, start: "2099-06-04" });
    const id = (await json(r)).id;
    made.plans.push(id);
    const P = `/api/crew/plans/${id}`;
    const v = (await json(await a(P))).plan;
    const d1 = v.content.days[0].id;
    const cell = n => ({ count: n, call: "08:00", end: "18:00", split: null, notes: null, kit: null });
    const content = { days: [{ id: d1, date: "2099-06-04", label: "" }, { id: "htd2", date: "2099-06-05", label: "" }], roles: [{ id: "htcc", role: "Crew Chief", type: "crew" }, { id: "htr1", role: "Telehandler op", type: "crew", skillId: skill.id, minLevel: 1 }], cells: { [`htcc:${d1}`]: cell(1), [`htr1:${d1}`]: cell(2), [`htr1:htd2`]: cell(2) } };
    ok((await send(a, P, "PUT", { content })).status === 200, "the booking's role needs the skill");
    r = await send(a, `${P}/people`, "POST", { roleId: "htr1", crewId: lee.id });
    let body = await json(r);
    ok(r.status === 403 && body.ticketBlock && body.missing?.includes(`ZZ HT Lift ${tag}`) && body.error.includes("can't be booked"), "no ticket: Lee can't be picked");
    r = await send(a, `${P}/people`, "POST", { roleId: "htr1", crewId: lee.id, confirmClash: true, overrideSkill: true, reason: "urgent" });
    ok(r.status === 403 && (await json(r)).ticketBlock, "and there's no booking them anyway");
    const q = await db.crewQualification.create({ data: { crewId: lee.id, kind: "other", title: `ZZLIFT${tag} card`, expiresAt: new Date("2099-06-04T00:00:00Z") } });
    body = await json(await send(a, `${P}/people`, "POST", { roleId: "htr1", crewId: lee.id }));
    ok(body.ticketBlock && body.error.includes("runs out 4 Jun 2099"), "a ticket running out before the last day booked (5 Jun) still blocks, and says when");
    await db.crewQualification.update({ where: { id: q.id }, data: { expiresAt: new Date("2099-12-31T00:00:00Z") } });
    d = await json(await m("/api/hs/training"));
    ok(row(d, `ZZ HT Lee ${tag}`).cells[lift].state === "ok", "the ticket on his crew record shows ✓ on the matrix (matched by the word in its title)");
    r = await send(a, `${P}/people`, "POST", { roleId: "htr1", crewId: lee.id });
    ok(r.status === 201, "in date to the end: he's picked");

    // Sending: run out since being picked → held back
    await db.crewQualification.update({ where: { id: q.id }, data: { expiresAt: new Date("2099-06-04T00:00:00Z") } });
    const picks = (await json(await a(`${P}/people`))).picks.filter(k => k.roleId === "htr1");
    body = await json(await send(a, `${P}/send`, "POST", { as: "pencil", pickIds: picks.map(k => k.id) }));
    ok(body.noTicket?.includes(`ZZ HT Lee ${tag}`) && body.sent.length === 0, "a ticket that now runs out too soon holds the booking back");

    // A role without the skill isn't affected
    ok((await send(a, `${P}/people`, "POST", { roleId: "htcc", crewId: mo.id })).status === 201, "a role with no skill needs no ticket");

    // Needs by company
    const ren = await db.hsCompany.findUnique({ where: { code: "REN" } });
    r = await send(a, "/api/hs/training/needs", "POST", { typeId: lift, companyId: ren.id });
    const companyNeed = (await json(r)).id;
    d = await json(await m("/api/hs/training"));
    ok(r.status === 201 && d.needs.some(n => n.id === companyNeed && n.company === "REN"), "everyone at a company can need a ticket");
    ok((await send(a, `/api/hs/training/needs?id=${companyNeed}`, "DELETE")).status === 200, "and it can be taken off");

    // Staff tickets (staff not in the crew directory)
    ok((await send(m, "/api/hs/training/tickets", "POST", { typeId: lift, userId: member.id })).status === 403, "a member can't add tickets");
    r = await send(a, "/api/hs/training/tickets", "POST", { typeId: lift, userId: member.id, title: "ZZ HT card", expiresAt: "2099-01-31" });
    const tid = (await json(r)).id;
    ok(r.status === 201, "an admin adds a ticket for a member of staff");
    ok((await send(a, "/api/hs/training/tickets", "POST", { typeId: lift, userId: member.id, expiresAt: "31/01/2099" })).status === 400, "dates have to be real dates");
    d = await json(await m("/api/hs/training"));
    const me = d.people.find(p => p.kind === "user" && p.id === member.id);
    ok(me.cells[lift].state === "ok" && me.cells[lift].expiresAt?.startsWith("2099-01-31"), "it shows on their row");
    ok((await send(a, `/api/hs/training/tickets/${tid}`, "PATCH", { expiresAt: "2099-02-28" })).status === 200 && (await db.hsTicket.findUnique({ where: { id: tid } })).expiresAt.toISOString().startsWith("2099-02-28"), "renewed with a new date");
    await db.crew.update({ where: { id: mo.id }, data: { userId: member.id } });
    r = await send(a, "/api/hs/training/tickets", "POST", { typeId: lift, userId: member.id });
    ok(r.status === 409 && (await json(r)).crewId === mo.id, "someone in the crew directory gets their tickets on the crew record instead");
    d = await json(await m("/api/hs/training"));
    ok(!d.people.some(p => p.kind === "user" && p.id === member.id) && row(d, `ZZ HT Mo ${tag}`).companies.join() === "PSG,TWS" && row(d, `ZZ HT Mo ${tag}`).cells[lift].state === "ok", "and they're one row: crew record and staff tickets together");
    await db.crew.update({ where: { id: mo.id }, data: { userId: null } });
    ok((await send(a, `/api/hs/training/tickets/${tid}`, "DELETE")).status === 200 && !(await db.hsTicket.findUnique({ where: { id: tid } })), "a staff ticket can be removed");

    // Archiving a type takes it off the matrix and stops it being needed
    ok((await send(a, `/api/hs/training/types/${lift}`, "PATCH", { archived: true })).status === 200, "a ticket type can be archived");
    d = await json(await m("/api/hs/training"));
    ok(!d.types.some(t => t.id === lift), "it's off the matrix");
    await db.crewSkillLevel.create({ data: { crewId: mo.id, skillId: skill.id, level: 2 } });
    ok((await send(a, `${P}/people`, "POST", { roleId: "htr1", crewId: mo.id })).status === 201, "and no longer blocks bookings");
  } finally {
    await db.crewPlan.deleteMany({ where: { OR: [{ id: { in: made.plans.filter(Boolean) } }, { name: `ZZ HT Show ${tag}` }] } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    await db.hsTicket.deleteMany({ where: { OR: [{ title: "ZZ HT card" }, { typeId: { in: made.types } }] } }).catch(() => {});
    await db.hsTicketType.deleteMany({ where: { OR: [{ id: { in: made.types } }, { name: { startsWith: "ZZ HT " } }] } }).catch(() => {});
    if (made.group) await db.skillGroup.delete({ where: { id: made.group } }).catch(() => {});
  }
});
