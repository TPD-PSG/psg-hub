import { run } from "./lib.mjs";
import { places, cleanDays, doesRole, outOfDate, blockedDates, canSend, hotelDefault, pickMessage, roleDays } from "../lib/crewPickCore.ts";

// Replacing TeamTrack, stage 2b (7 Dec 2026): picking people for a crew booking and sending it. The
// picker (does the role, in date, can't work, busy elsewhere), picks with days, status and hotel,
// sending as a pencil or confirmed with a sent log, and the private link where people accept or say
// they can't (the place opens again and the PM is told). Own test data (example.test), removed at the end.
export default () => run("crew-picks", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });

  // ── Rules ───────────────────────────────────────────────────────────────
  const cell = n => ({ count: n, call: "08:00", end: "18:00", split: null, notes: null, kit: null });
  const plan = { days: [{ id: "d1", date: "2099-05-04", label: "In" }, { id: "d2", date: "2099-05-05", label: "Out" }], roles: [{ id: "r1", role: "Rigger", type: "freelancer" }], cells: { "r1:d1": cell(2), "r1:d2": cell(1) } };
  const pl = places(plan, [{ id: 1, roleId: "r1", dayIds: ["d1", "d2"], status: "confirmed" }, { id: 2, roleId: "r1", dayIds: ["d1"], status: "declined" }]);
  ok(pl.find(p => p.dayId === "d1").open === 1 && pl.find(p => p.dayId === "d2").open === 0, "places: someone who can't do it leaves the place open");
  ok(places(plan, [{ id: 1, roleId: "r1", dayIds: ["d2"], status: "quote" }, { id: 2, roleId: "r1", dayIds: ["d2"], status: "pencil" }]).find(p => p.dayId === "d2").over === 1, "more picked than needed shows as over");
  ok(cleanDays(plan, "r1", ["d2", "zz"]).data.join() === "d2" && cleanDays(plan, "r1", undefined).data.join() === "d1,d2" && cleanDays(plan, "r1", []).error, "a pick works some or all of the role's days, at least one");
  ok(roleDays(plan, "r1").length === 2 && roleDays(plan, "nope").length === 0, "a role's days");
  ok(doesRole("Rigger", "Rigging", []) === false && doesRole("Rigger", "Lighting", ["Head Rigger"]) && doesRole("Stage crew", "stage-crew", []) && !doesRole("", "x", []), "does the role: department or skills");
  ok(outOfDate("2099-05-05", [{ title: "IPAF", expiresAt: "2099-05-01" }, { title: "First aid", expiresAt: null }], "2100-01-01", true).join() === "IPAF" && outOfDate("2099-05-05", [], null, true)[0].startsWith("No public liability") && outOfDate("2099-05-05", [], null, false).length === 0, "out of date: tickets, and insurance for freelancers");
  ok(blockedDates(["2099-05-04", "2099-05-05"], [{ startDate: "2099-05-05", endDate: "2099-05-09" }]).join() === "2099-05-05", "can't-work days");
  ok(canSend("quote", "pencil") && canSend("pencil", "confirmed") && !canSend("confirmed", "pencil") && !canSend("declined", "confirmed"), "sending moves forward only");
  ok(hotelDefault("freelancer") === "booked" && hotelDefault("crew") === "none" && hotelDefault("staff") === "own", "hotel by worker type");
  ok(pickMessage("pencil", null, false).includes("hold") && pickMessage("confirmed", "accepted", false).includes("accepted") && pickMessage("confirmed", null, true).includes("finished"), "what they're told on their link");

  // ── On the Hub ──────────────────────────────────────────────────────────
  const made = { plans: [], crew: [] };
  try {
    const a = await login(admin.email), m = await login(member.email), f = await login(free.email);
    const mk = data => db.crew.create({ data: { worksFor: "psg", ...data } }).then(c => (made.crew.push(c.id), c));
    const ann = await mk({ name: "ZZ Pick Ann", discipline: "Rigger", workerType: "freelancer", email: "pick-ann@example.test", insuranceExpiry: new Date("2100-01-01") });
    const bob = await mk({ name: "ZZ Pick Bob", discipline: "Lighting", skills: JSON.stringify(["Rigger"]), workerType: "crew", isFreelance: false, phone: "07700 900123" });
    const cat = await mk({ name: "ZZ Pick Cat", discipline: "Rigger", workerType: "freelancer", insuranceExpiry: new Date("2100-01-01") });
    const dan = await mk({ name: "ZZ Pick Dan", discipline: "Rigger", workerType: "freelancer", insuranceExpiry: new Date("2099-05-01") });
    await db.crewUnavailable.create({ data: { crewId: cat.id, startDate: new Date("2099-05-05"), endDate: new Date("2099-05-06"), reason: "Wedding" } });

    // Dan is confirmed on another booking on the first day
    const other = await db.crewPlan.create({ data: { name: "ZZ Pick other job", status: "confirmed", content: JSON.stringify({ days: [{ id: "o1", date: "2099-05-04", label: "" }], roles: [{ id: "or", role: "Rigger", type: "freelancer" }], cells: { "or:o1": cell(1) } }) } });
    made.plans.push(other.id);
    await db.crewPlanPick.create({ data: { planId: other.id, roleId: "or", crewId: dan.id, dayIds: JSON.stringify(["o1"]), status: "confirmed", token: `zzpickother${Date.now()}abcdefgh` } });

    let r = await send(a, "/api/crew/plans", "POST", { from: "blank", name: "ZZ Pick get-in", start: "2099-05-04" });
    const id = (await json(r)).id;
    made.plans.push(id);
    const P = `/api/crew/plans/${id}`;
    let v = (await json(await a(P))).plan;
    const chief = v.content.roles[0].id, d1 = v.content.days[0].id;
    const content = { days: [{ id: d1, date: "2099-05-04", label: "In" }, { id: "zzd2", date: "2099-05-05", label: "Out" }], roles: [{ id: chief, role: "Crew Chief", type: "crew" }, { id: "zzr1", role: "Rigger", type: "freelancer" }], cells: { [`${chief}:${d1}`]: cell(1), [`${chief}:zzd2`]: cell(1), [`zzr1:${d1}`]: cell(2), "zzr1:zzd2": cell(2) } };
    ok((await send(a, P, "PUT", { content, wear: "Blacks", notes: "Load in at the dock" })).status === 200, "the plan is saved");

    ok((await f(`${P}/candidates?roleId=zzr1`)).status === 403 && (await f(`${P}/people`)).status === 403, "freelancers can't see the picker");
    let d = await json(await m(`${P}/candidates?roleId=zzr1`));
    const c = n => d.people.find(x => x.name === n);
    ok(c("ZZ Pick Ann")?.free && c("ZZ Pick Ann").doesRole && c("ZZ Pick Ann").expired.length === 0 && c("ZZ Pick Bob").doesRole, "the picker: Ann is free and does the role; Bob rigs as a skill");
    ok(c("ZZ Pick Cat").cantWork.join() === "2099-05-05" && !c("ZZ Pick Cat").free, "Cat can't work the second day");
    ok(c("ZZ Pick Dan").busy.some(b => b.label === "ZZ Pick other job" && b.date === "2099-05-04") && c("ZZ Pick Dan").expired.includes("Public liability insurance"), "Dan is busy on another booking, and his insurance runs out");
    ok(d.people.findIndex(x => x.name === "ZZ Pick Ann") < d.people.findIndex(x => x.name === "ZZ Pick Dan"), "free people come first");
    ok((await m(`${P}/candidates?roleId=nope`)).status === 400, "only roles on the plan");

    ok((await send(m, `${P}/people`, "POST", { roleId: "zzr1", crewId: ann.id })).status === 403, "Productions-only staff can't pick");
    r = await send(a, `${P}/people`, "POST", { roleId: "zzr1", crewId: ann.id });
    d = await json(r);
    const annPick = d.picks?.find(k => k.crewId === ann.id);
    ok(r.status === 201 && annPick.status === "quote" && annPick.hotel === "booked" && annPick.dayIds.length === 2, "Ann is picked on both days, hotel booked (freelancer)");
    ok((await send(a, `${P}/people`, "POST", { roleId: "zzr1", crewId: ann.id })).status === 409, "not twice for one role");
    r = await send(a, `${P}/people`, "POST", { roleId: chief, crewId: bob.id });
    d = await json(r);
    const bobPick = d.picks.find(k => k.crewId === bob.id);
    ok(r.status === 201 && bobPick.hotel === "none" && d.chief?.name === "ZZ Pick Bob" && d.chief.phone === "07700 900123", "Bob is crew chief, no hotel (crew)");
    r = await send(a, `${P}/people`, "POST", { roleId: "zzr1", crewId: cat.id });
    d = await json(r);
    ok(r.status === 409 && d.clash && d.error.includes("can't work"), "picking someone who can't work warns first");
    r = await send(a, `${P}/people`, "POST", { roleId: "zzr1", crewId: dan.id });
    ok(r.status === 409 && (await json(r)).error.includes("ZZ Pick other job"), "…and someone busy elsewhere");
    r = await send(a, `${P}/people`, "POST", { roleId: "zzr1", crewId: cat.id, dayIds: [d1], confirmClash: true });
    d = await json(r);
    const catPick = d.picks.find(k => k.crewId === cat.id);
    ok(r.status === 201 && catPick.dayIds.join() === d1, "picked anyway, on the first day only");
    ok(d.places.find(p => p.roleId === "zzr1" && p.dayId === "zzd2").open === 1 && d.places.find(p => p.roleId === "zzr1" && p.dayId === d1).open === 0, "one rigger still needed on the second day");
    r = await send(a, `${P}/people`, "POST", { roleId: "zzr1", userId: admin.id });
    ok(r.status === 201 && (await json(r)).picks.find(k => k.userId === admin.id).hotel === "own", "staff can be picked too: own arrangements");
    const staffPick = (await json(await a(`${P}/people`))).picks.find(k => k.userId === admin.id);
    ok((await send(a, `${P}/people`, "POST", { roleId: "zzr1", userId: client_id() })).status === 400, "only PSG staff from the staff list");

    ok((await send(a, `${P}/people/${annPick.id}`, "PUT", { hotel: "spa" })).status === 400 && (await send(a, `${P}/people/${annPick.id}`, "PUT", { status: "booked" })).status === 400 && (await send(a, `${P}/people/${annPick.id}`, "PUT", { dayIds: [] })).status === 400, "bad hotel, status or days refused");
    r = await send(a, `${P}/people/${annPick.id}`, "PUT", { hotel: "booked", hotelNote: "Premier Inn, 2 nights" });
    ok(r.status === 200 && (await json(r)).picks.find(k => k.id === annPick.id).hotelNote === "Premier Inn, 2 nights", "the hotel note is saved");
    ok((await send(a, `${P}/people/${staffPick.id}`, "DELETE")).status === 200, "someone never told can be taken off");
    ok((await send(a, P, "PUT", { content: { ...content, roles: content.roles.filter(x => x.id !== "zzr1"), cells: {} } })).status === 409, "a role with people picked stays on the plan");

    ok((await send(a, `${P}/send`, "POST", { as: "maybe", pickIds: [annPick.id] })).status === 400 && (await send(a, `${P}/send`, "POST", { as: "pencil", pickIds: [] })).status === 400, "send as a pencil or confirmed, to someone");
    ok((await send(m, `${P}/send`, "POST", { as: "pencil", pickIds: [annPick.id] })).status === 403, "Productions-only staff can't send");
    r = await send(a, `${P}/send`, "POST", { as: "pencil", pickIds: [annPick.id, catPick.id] });
    d = await json(r);
    ok(r.status === 200 && d.sent.length === 2 && d.picks.find(k => k.id === annPick.id).status === "pencil" && d.picks.find(k => k.id === annPick.id).toldAt, "Ann and Cat are pencilled");
    ok(d.messages.length === 2 && d.messages.every(x => x.kind === "pencil" && x.subject.startsWith("Pencilled: Rigger, ZZ Pick get-in")), "both are in the sent log");
    r = await send(a, `${P}/send`, "POST", { as: "confirmed", pickIds: [annPick.id, bobPick.id] });
    d = await json(r);
    ok(d.sent.length === 2 && d.picks.find(k => k.id === bobPick.id).status === "confirmed", "Ann and Bob are confirmed");
    ok((await json(await send(a, `${P}/send`, "POST", { as: "pencil", pickIds: [annPick.id] }))).skipped.length === 1, "a confirmed person isn't sent back to pencil");
    ok((await send(a, `${P}/people/${annPick.id}`, "DELETE")).status === 409, "someone told is released, not removed");

    // Their link
    const tok = (await db.crewPlanPick.findUnique({ where: { id: annPick.id } })).token;
    const quoteTok = (await db.crewPlanPick.create({ data: { planId: id, roleId: "zzr1", crewId: dan.id, dayIds: JSON.stringify(["zzd2"]), status: "quote", token: `zzpickquote${Date.now()}abcdefgh` } })).token;
    r = await anon(`/api/crew-booking/${tok}`);
    d = await json(r);
    ok(r.status === 200 && d.job.role === "Rigger" && d.job.days.length === 2 && d.job.days[0].includes("08:00–18:00") && d.job.chief?.name === "ZZ Pick Bob" && d.job.wear === "Blacks" && d.job.hotel === "Hotel booked by us" && d.canAnswer, "Ann's link: her days, times, crew chief, wear and hotel");
    ok(!JSON.stringify(d).includes("dayRate") && !("token" in d), "no rates on the link");
    ok((await anon(`/api/crew-booking/${quoteTok}`)).status === 404 && (await anon("/api/crew-booking/not-a-real-token-at-all-xx")).status === 404, "nothing to see before they're told, or with a wrong link");
    ok((await anon(`/crew-booking/${tok}`)).status === 200, "the link opens without a login");
    r = await send(anon, `/api/crew-booking/${tok}`, "POST", { answer: "maybe" });
    ok(r.status === 400, "accept or can't");
    r = await anon(`/api/crew-booking/${tok}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answer: "accepted" }) });
    d = await json(r);
    ok(r.status === 200 && d.answer === "accepted" && d.message.includes("accepted"), "Ann accepts");
    const bobTok = (await db.crewPlanPick.findUnique({ where: { id: bobPick.id } })).token;
    r = await anon(`/api/crew-booking/${bobTok}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answer: "declined", note: "Van's broken" }) });
    d = await json(r);
    ok(r.status === 200 && d.status === "declined" && !d.canAnswer, "Bob can't do it");
    d = await json(await a(`${P}/people`));
    ok(d.picks.find(k => k.id === bobPick.id).reply === "Van's broken" && d.chief === null && d.places.find(p => p.roleId === chief && p.dayId === d1).open === 1, "his place opens again and there's no crew chief");
    ok(d.messages.some(x => x.kind === "declined" && x.subject.includes("can't do Crew Chief")) && d.messages.some(x => x.kind === "accepted"), "answers go in the log (and to the PM)");
    const pmNote = await db.notification.findFirst({ where: { userId: admin.id, kind: "crew_booking_answered", title: { contains: "ZZ Pick Bob" } } });
    ok(!!pmNote, "the PM is told");

    r = await send(a, `${P}/people/${annPick.id}`, "PUT", { status: "released" });
    d = await json(r);
    ok(d.picks.find(k => k.id === annPick.id).status === "released" && d.messages[0].kind === "released", "letting Ann go tells her");
    ok((await json(await anon(`/api/crew-booking/${tok}`))).message.includes("no longer need"), "her link says so");

    // The planner and other clash checks see crew bookings
    r = await send(a, `/api/crew/plans/${other.id}/people`, "POST", { roleId: "or", crewId: cat.id });
    ok(r.status === 409 && (await json(r)).error.includes("ZZ Pick get-in"), "Cat's pencil here shows as busy on the other job");
    ok((await a(`/crew/bookings/${id}`)).status === 200, "the booking page opens");
  } finally {
    await db.crewPlan.deleteMany({ where: { OR: [{ id: { in: made.plans.filter(Boolean) } }, { name: { startsWith: "ZZ Pick" } }] } }).catch(() => {});
    await db.notification.deleteMany({ where: { kind: "crew_booking_answered", title: { contains: "ZZ Pick" } } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
  }

  function client_id() { return users[1].id; }
});
