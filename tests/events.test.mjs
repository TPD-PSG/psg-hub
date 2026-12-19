import { run } from "./lib.mjs";
import { eventsRoleOf, visibleGroups, sectionOn, hiddenProdSections, eventNumber, datesLine, shortDates, eventDays, cleanTeamRoles, teamRowStatus } from "../lib/eventsCore.ts";

// Events (build plan, 18 Dec 2026). Stage 1.1: who gets Events and which events, New event, the list, an
// event's page and sections, its production kept out of Productions, and the events roles on the shared
// production sections (budget, contacts).
export default () => run("events", async ({ db, users, login, check, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const member = users.find(u => u.role === "member"), freelancer = users.find(u => u.role === "freelancer"), admin = users.find(u => u.role === "admin");
  const setPerms = (u, p) => db.user.update({ where: { id: u.id }, data: { permissions: JSON.stringify(p) } });
  const made = [];

  // ── The rules ──────────────────────────────────────────────────────────────
  // Stage 1.2: the Overview's week and Team box
  const wk = eventDays("2027-06-07", "2027-06-11", "2027-06-13", "2027-06-15");
  ok(wk.length === 9 && wk[0].phase === "Build" && wk[4].phase === "Live" && wk[6].phase === "Live" && wk[7].phase === "De-rig", "the week strip runs build, live, de-rig");
  ok(eventDays(null, null, null, null).length === 0, "no dates, no week strip");
  const tr = cleanTeamRoles([{ role: "Crew (build)", needed: 16, booked: 12 }, { role: "Site manager", name: "Sam", status: "set" }, { role: "Crew (de-rig)", needed: "" }]);
  ok("data" in tr && teamRowStatus(tr.data[0]).status === "4 to book" && teamRowStatus(tr.data[0]).who === "12 of 16" && teamRowStatus(tr.data[1]).status === "Set" && tr.data[2].needed === null, "Team box: crew numbers, named people, a blank crew row stays a numbers row");
  ok("error" in cleanTeamRoles([{ role: "" }]) && "error" in cleanTeamRoles([{ role: "Crew", needed: -1 }]), "Team box: a row with no role, or a negative number, is refused");
  const P = p => JSON.stringify(p);
  ok(eventsRoleOf("admin", null) === "director", "admins count as directors");
  ok(eventsRoleOf("member", P({ modules: ["productions"] })) === null && eventsRoleOf("member", null) === null, "staff without the Events tick don't get Events");
  ok(eventsRoleOf("member", P({ modules: ["events"], eventsRole: "pm" })) === "pm" && eventsRoleOf("member", P({ modules: ["events"] })) === "lead", "the events role from Admin › Users (events lead if none picked)");
  ok(eventsRoleOf("member", P({ modules: ["finance"] })) === "finance", "the Finance tick counts as Finance for Events");
  ok(eventsRoleOf("freelancer", P({ modules: ["events"], eventsRole: "director" })) === "crew" && eventsRoleOf("client", P({ modules: ["events"] })) === null, "freelancers are always crew; clients never come in through Users");
  const keys = (r, t, o) => visibleGroups(r, t, o).flatMap(g => g.sections.map(s => s.key));
  ok(keys("lead", "outdoor").includes("budget") && keys("lead", "outdoor").includes("overview"), "an events lead sees the budget and overview");
  ok(!keys("crew", "outdoor").includes("budget") && !keys("crew", "outdoor").includes("overview"), "crew don't see the budget or overview");
  ok(hiddenProdSections("crew").includes("budget") && hiddenProdSections("pm").length === 0, "crew are kept out of the production's budget; PMs aren't");
  ok(sectionOn("guests", "awards", null) && !sectionOn("guests", "outdoor", null) && sectionOn("guests", "outdoor", { guests: true }), "sections follow the type, and an event can switch one on");
  ok(eventNumber(2027, 1) === "EV-27-001", "event numbers read EV-27-001");
  ok(datesLine("2027-06-07", "2027-06-11", "2027-06-13", "2027-06-15") === "build 7 Jun, live 11–13 Jun 2027, de-rig to 15 Jun", "the header's dates read like the mock-up");
  ok(shortDates("2027-06-11", "2027-06-13") === "11–13 Jun", "the list's dates read like the mock-up");

  try {
    const m = await login(member.email), f = await login(freelancer.email), a = await login(admin.email);

    // ── Who gets Events ────────────────────────────────────────────────────────
    await check("member", "no Events tick: list refused", m("/api/event-records"), 403);
    await check("freelancer", "no Events tick at all", f("/api/event-records"), 403);
    await setPerms(member, { modules: ["productions", "events"], allProductions: false, eventsRole: "lead" });
    const m2 = await login(member.email);
    await check("member", "events lead: list", m2("/api/event-records"), 200);

    // ── New event ──────────────────────────────────────────────────────────────
    let r = await m2("/api/event-records", { method: "POST", body: JSON.stringify({ name: "Test Festival", eventType: "outdoor" , buildStart: "2027-06-11", liveStart: "2027-06-07" }) });
    ok(r.status === 400, "dates the wrong way round are refused");
    r = await m2("/api/event-records", { method: "POST", body: JSON.stringify({ eventType: "outdoor" }) });
    ok(r.status === 400, "an event needs a name");
    r = await m2("/api/event-records", { method: "POST", body: JSON.stringify({ name: "Test Summer Festival", eventType: "outdoor", status: "confirmed", clientType: "business", site: "Test Park, Hanley", buildStart: "2027-06-07", liveStart: "2027-06-11", liveEnd: "2027-06-13", derigEnd: "2027-06-15", value: "25000", capacity: "5000" }) });
    const ev = await r.json();
    if (ev.id) made.push(ev.id);
    ok(r.status === 201 && /^EV-27-\d{3}$/.test(ev.number ?? ""), `New event sets it up with its number (${ev.number})`);
    const rec = await db.eventRecord.findUnique({ where: { id: ev.id }, include: { production: { include: { team: true } } } });
    ok(rec?.production.eventOnly === true && rec.production.type === "Event" && rec.production.startDate?.toISOString().startsWith("2027-06-07") && rec.production.endDate?.toISOString().startsWith("2027-06-15"), "it sits on a production row (build to de-rig), kept out of Productions");
    ok(rec?.production.team.some(t => t.userId === member.id) && rec?.eventsLeadId === member.id, "the person who set it up is on its team, as events lead");

    // ── The list and the event ────────────────────────────────────────────────
    const list = await (await m2("/api/event-records?year=2027")).json();
    const row = list.events?.find(e => e.id === ev.id);
    ok(row && row.place === "Test Park, Hanley" && row.value === 25000 && list.figures.confirmed >= 1 && list.figures.revenue >= 25000, "it's on the list, counted in the year's confirmed events and revenue");
    ok(list.months?.length === 7, "Coming up shows seven months");
    await check("member", "open the event", m2(`/api/event-records/${ev.id}`), 200);
    const sum = await (await m2(`/api/event-records/${ev.id}/summary`)).json();
    const sk = (sum.groups ?? []).flatMap(g => g.sections.map(s => s.key));
    ok(sk.includes("overview") && sk.includes("budget") && sk.includes("contacts") && !sk.includes("funds"), "its section menu shows the built sections an events lead sees");
    await check("member", "the event's page", m2(`/events/${ev.id}`), 200);
    await check("member", "All events page", m2("/events"), 200);

    // Kept out of Productions until PSG manage it
    const prods = await (await m2("/api/productions")).json();
    ok(Array.isArray(prods) && !prods.some(p => p.id === rec.productionId), "the event's production isn't in the Productions list");
    r = await m2(`/productions/${rec.productionId}`);
    ok(r.status >= 300 && r.status < 400 && (r.headers.get("location") ?? "").includes(`/events/${ev.id}`), "opening its production goes to the event");
    await check("member", "shared contacts section", m2(`/api/productions/${rec.productionId}/contacts`), 200);

    // ── Edit ───────────────────────────────────────────────────────────────────
    r = await m2(`/api/event-records/${ev.id}`, { method: "PUT", body: JSON.stringify({ name: "Test Summer Festival 2027", liveEnd: "2027-06-20" }) });
    ok(r.status === 400, "an edit that puts the live dates past the de-rig is refused");
    r = await m2(`/api/event-records/${ev.id}`, { method: "PUT", body: JSON.stringify({ name: "Test Summer Festival 2027", status: "live" }) });
    const ed = await r.json();
    ok(r.status === 200 && ed.production?.name === "Test Summer Festival 2027" && ed.status === "live", "Edit changes the name and status");

    // ── Stage 1.2: Overview, Team box, Production managed by PSG ───────────────
    r = await m2(`/api/event-records/${ev.id}/overview`);
    const ov = await r.json();
    ok(r.status === 200 && Array.isArray(ov.days) && ov.days.length === 9 && Array.isArray(ov.crewClashes) && Array.isArray(ov.stockClashes), "the Overview's week and clash lists");
    ok(Array.isArray(ed.teamRoles) && ed.teamRoles.some(t => t.role === "Site manager"), "a new event starts with the mock-up's team rows");
    r = await m2(`/api/event-records/${ev.id}`, { method: "PUT", body: JSON.stringify({ teamRoles: [{ role: "Site manager", name: "Sam", status: "set" }, { role: "Crew (build)", needed: 16, booked: 12 }] }) });
    const tm = await r.json();
    ok(r.status === 200 && tm.teamRoles.length === 2 && tm.teamRoles[1].needed === 16, "Edit team saves the rows");
    await check("member", "a team row with no role is refused", m2(`/api/event-records/${ev.id}`, { method: "PUT", body: JSON.stringify({ teamRoles: [{ role: " " }] }) }), 400);
    r = await m2(`/api/event-records/${ev.id}/pm`, { method: "PUT", body: JSON.stringify({ on: true, productionManager: "Pat PM" }) });
    const pm = await r.json();
    const linked = await db.production.findUnique({ where: { id: rec.productionId }, select: { eventOnly: true, productionManager: true } });
    ok(r.status === 200 && pm.pmManaged === true && !!pm.pmOnAt && linked.eventOnly === false && linked.productionManager === "Pat PM", "ticking Production managed by PSG puts it in Productions, with its PM");
    const prods2 = await (await m2("/api/productions")).json();
    ok(prods2.some(p => p.id === rec.productionId), "…so it's in the Productions list");
    r = await m2(`/productions/${rec.productionId}`);
    const html = await r.text();
    ok(r.status === 200 && html.includes("Linked to an event") && html.includes(`/events/${ev.id}`), "its production page says it's linked to the event, with a way back");
    await check("admin", "deleting the production of an event is refused (it would take the event too)", a(`/api/productions/${rec.productionId}`, { method: "DELETE" }), 409);
    r = await m2(`/api/event-records/${ev.id}/pm`, { method: "PUT", body: JSON.stringify({ on: false }) });
    const back = await db.production.findUnique({ where: { id: rec.productionId }, select: { eventOnly: true } });
    ok(r.status === 200 && back.eventOnly === true && (await db.eventRecord.count({ where: { id: ev.id } })) === 1, "unticking takes it out of Productions again; nothing is deleted");

    // ── Other roles ────────────────────────────────────────────────────────────
    await check("admin", "a director sees every event", a(`/api/event-records/${ev.id}`), 200);
    await setPerms(member, { modules: ["productions", "events"], allProductions: false, eventsRole: "pm" });
    await db.productionTeam.deleteMany({ where: { productionId: rec.productionId, userId: member.id } });
    const m3 = await login(member.email);
    await check("member", "a PM not on the team: refused", m3(`/api/event-records/${ev.id}`), 403);
    await check("member", "…and its production too", m3(`/api/productions/${rec.productionId}/contacts`), 403);
    await db.productionTeam.create({ data: { productionId: rec.productionId, userId: member.id } });
    await check("member", "a PM on the team can't turn production management on", m3(`/api/event-records/${ev.id}/pm`, { method: "PUT", body: JSON.stringify({ on: true }) }), 403);
    await db.productionTeam.deleteMany({ where: { productionId: rec.productionId, userId: member.id } });
    await setPerms(member, { modules: ["finance"], allProductions: false });
    const m4 = await login(member.email);
    await check("member", "Finance tick: sees every event", m4(`/api/event-records/${ev.id}`), 200);
    await check("member", "Finance: shared contacts", m4(`/api/productions/${rec.productionId}/contacts`), 200);
    await check("member", "Finance can't change the event", m4(`/api/event-records/${ev.id}`, { method: "PUT", body: JSON.stringify({ name: "x" }) }), 403);
    const other = await db.production.findFirst({ where: { eventOnly: false, archived: false }, select: { id: true } });
    if (other) await check("member", "Finance-only (no Productions): not other productions", m4(`/api/productions/${other.id}/contacts`), 403);
    await check("member", "a browser can't send the Events mark itself", m4(`/api/productions/${rec.productionId}/contacts`, { headers: { "x-hub-events-door": "1" } }), 400);
    await check("member", "Finance can't set up events", m4("/api/event-records", { method: "POST", body: JSON.stringify({ name: "x", eventType: "outdoor" }) }), 403);

    await setPerms(freelancer, { modules: ["events"], allProductions: false });
    const f2 = await login(freelancer.email);
    await check("freelancer", "crew not on the team: refused", f2(`/api/event-records/${ev.id}`), 403);
    await db.productionTeam.create({ data: { productionId: rec.productionId, userId: freelancer.id } });
    await check("freelancer", "crew on the team: opens it", f2(`/api/event-records/${ev.id}`), 200);
    await check("freelancer", "crew: not the shared contacts sheet", f2(`/api/productions/${rec.productionId}/contacts`), 403);
    await check("freelancer", "crew can't set up events", f2("/api/event-records", { method: "POST", body: JSON.stringify({ name: "x", eventType: "outdoor" }) }), 403);
  } finally {
    for (const id of made) {
      const e = await db.eventRecord.findUnique({ where: { id }, select: { productionId: true } });
      if (e) await db.production.delete({ where: { id: e.productionId } }).catch(() => {});
    }
  }
});
