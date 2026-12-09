import { run } from "./lib.mjs";
import { chiefRole } from "../lib/crewPickCore.ts";
import { cleanPlan, planChecks, planSummary, shiftHours, shiftCost, isNight, onDates, asTemplate, fromCoster, fromCrewLines, blankPlan, cellKey, readPlan } from "../lib/crewPlanCore.ts";

// Replacing TeamTrack, stage 2a (7 Dec 2026): building a crew booking. The plan (days × roles, people,
// call and finish, splits, nights), the live summary, rest and long-day checks, templates, copies and
// starting from a signed-off coster or a confirmed hire's crew lines. Own test data, removed at the end.
export default () => run("crew-plans", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });

  // ── Rules ───────────────────────────────────────────────────────────────
  const cell = (count, call, end, split = null) => ({ count, call, end, split, notes: null, kit: null });
  const plan = {
    days: [{ id: "d2", date: "2099-03-03", label: "Fit-up" }, { id: "d1", date: "2099-03-02", label: "Get-in" }],
    roles: [{ id: "r1", role: " Stage  Crew ", type: "freelancer" }, { id: "r2", role: "LX", type: "crew" }],
    cells: { "r1:d1": cell(4, "08:00", "23:00"), "r1:d2": cell(3, "08:00", "18:00"), "r2:d1": cell(2, "22:00", "06:00"), "r2:d2": cell(0, null, null), "r9:d1": cell(5, null, null) },
  };
  let c = cleanPlan(plan);
  ok(!c.error && c.data.days[0].id === "d1" && c.data.roles[0].role === "Stage Crew" && !c.data.roles.some(r => r.role === "Crew Chief"), "days are put in date order and names tidied; no Crew Chief is added (it's optional)");
  ok(Object.keys(c.data.cells).length === 3 && !c.data.cells["r2:d2"] && !c.data.cells["r9:d1"], "empty cells and cells for unknown roles are dropped");
  ok(cleanPlan({ ...plan, days: [] }).error && cleanPlan({ ...plan, days: [{ id: "d1", date: null, label: "" }] }).error && cleanPlan({ ...plan, days: [{ id: "a", date: "2099-01-01" }, { id: "b", date: "2099-01-01" }] }).error, "a booking needs days, each with its own date");
  ok(!cleanPlan({ ...plan, days: [{ id: "d1", date: null, label: "Get-in" }] }, { template: true }).error, "a template has no dates");
  ok(cleanPlan({ ...plan, cells: { "r1:d1": cell(51, null, null) } }).error && cleanPlan({ ...plan, cells: { "r1:d1": cell(1.5, null, null) } }).error, "0 to 50 whole people a day");
  ok(cleanPlan({ ...plan, cells: { "r1:d1": cell(1, "08:00", "12:00", { call: "14:00", end: null }) } }).error, "a split's second part needs both times");
  ok(cleanPlan({ ...plan, roles: [{ id: "r1", role: "" }] }).error && cleanPlan({ ...plan, cells: { "r1:d1": cell(1, "8am", "12:00") } }).data.cells["r1:d1"].call === null, "roles need names; times must look like 08:00");

  ok(shiftHours(cell(1, "08:00", "23:00")) === 15 && shiftHours(cell(1, "22:00", "06:00")) === 8 && isNight(cell(1, "22:00", "06:00")) && shiftHours(cell(1, null, null)) === null, "hours, with nights running past midnight");
  ok(shiftHours(cell(1, "08:00", "12:00", { call: "18:00", end: "23:00" })) === 9, "a split shift counts both parts");
  const rate = { dayRate: 200, halfDayRate: 100, overtimeAfter: 10, overtimeRate: 30 };
  ok(shiftCost(cell(1, "08:00", "12:00"), rate) === 100 && shiftCost(cell(1, "08:00", "18:00"), rate) === 200 && shiftCost(cell(1, "08:00", "20:00"), rate) === 260 && shiftCost(cell(1, null, null), rate) === 200, "half day if 5 hours or less, overtime past the role's limit, a day without times");

  const checks = planChecks(c.data);
  ok(checks.some(w => w.kind === "long" && w.text.includes("15 hours")) && checks.some(w => w.kind === "rest" && w.text.includes("9 hours' rest for 3 people")), "a 15-hour day and 9 hours' rest are flagged");
  ok(planChecks(cleanPlan({ ...plan, cells: { "r1:d1": cell(2, "08:00", "18:00"), "r1:d2": cell(2, "08:00", "18:00") } }).data).length === 0, "14 hours' rest and a 10-hour day are fine");
  ok(planChecks(cleanPlan({ ...plan, cells: { "r1:d1": cell(2, "08:00", "18:00"), "r1:d2": cell(2, "08:00", "18:00") } }).data, { maxDay: 9, minRest: 15, breakAfter: 5, breakMinutes: 60 }).map(w => w.kind).sort().join() === "long,long,rest", "the safe-working settings change the limits (a 9-hour day, 15 hours' rest)");
  ok(planChecks(cleanPlan({ ...plan, days: [{ id: "d1", date: "2099-03-02" }, { id: "d2", date: "2099-03-05" }] }).data).every(w => w.kind !== "rest"), "no rest check across a gap of days");
  const night = cleanPlan({ ...plan, cells: { "r2:d1": cell(1, "22:00", "06:00"), "r2:d2": cell(1, "14:00", "22:00") } }).data;
  ok(planChecks(night).some(w => w.kind === "rest" && w.text.includes("8 hours")), "a night shift's rest counts from its finish next morning");

  const s = planSummary(c.data, role => (role === "Stage Crew" ? rate : null), 2000);
  ok(s.shifts === 9 && s.peak === 6 && s.peakDay === "Get-in 2099-03-02", "shifts and the busiest day");
  ok(s.people.freelancer === 4 && s.people.crew === 2 && s.rooms === 4 && s.roomNights === 3, "people of each type at their most; rooms and room nights for freelancers only");
  ok(s.cost === 4 * 300 + 3 * 200 && s.unpriced.includes("LX") && s.quoted === 2000, "the cost at the rate card (freelancers: a 15-hour day is a day and a half), unpriced roles named, against the quote");
  // The client charge at the rate card (7 Dec 2026): set on its own terms, not the pay rules
  const charged = (charge) => planSummary(c.data, role => (role === "Stage Crew" ? { ...rate, charge } : null), 2000);
  const byDay = charged({ chargeUnit: "day", chargeRate: 250, chargeHalfDayRate: null, chargeHours: null });
  ok(byDay.charge === 7 * 250 && byDay.uncharged.includes("LX") && !byDay.uncharged.includes("Stage Crew"), "charged by the day: every shift a day (a 15-hour day is still a day to the client); roles with no charge named");
  ok(charged({ chargeUnit: "job", chargeRate: 500, chargeHalfDayRate: null, chargeHours: null }).charge === 4 * 500, "charged for the job: once for each person (4 at the most)");
  ok(s.charge === 0, "no charges on the card: nothing");

  const tpl = asTemplate(c.data);
  ok(tpl.days.every(d => d.date === null) && tpl.days[0].label === "Get-in", "a template drops the dates, keeps the rest");
  const again = onDates(tpl, "2099-05-10"), copy = onDates(cleanPlan({ ...plan, days: [{ id: "d1", date: "2099-03-02" }, { id: "d2", date: "2099-03-05" }] }).data, "2099-06-01");
  ok(again.days.map(d => d.date).join() === "2099-05-10,2099-05-11" && copy.days.map(d => d.date).join() === "2099-06-01,2099-06-04", "laid on new dates, keeping the gaps");
  const fc = fromCoster({ days: [{ id: "a", label: "In", date: "2099-03-02" }, { id: "b", label: "Spare", date: null }], rows: [{ position: "Carpenter", days: { a: 1, b: 1 } }, { position: "carpenter", days: { a: 1 } }, { position: "Contingency", days: { a: 1 } }, { position: "LX", days: { a: 0 } }] });
  ok(fc.days.length === 1 && fc.roles.map(r => r.role).join() === "Carpenter" && fc.cells[cellKey(fc.roles[0].id, fc.days[0].id)].count === 2, "a coster: its dated days, a role per position, contingency left out");
  const fl = fromCrewLines([{ role: "Rigger", people: 2, days: 2, first: "2099-04-01" }, { role: "LX", people: 1, days: 0.5, first: "2099-04-02" }]);
  ok(fl.days.map(d => d.date).join() === "2099-04-01,2099-04-02" && fl.cells[cellKey(fl.roles[0].id, fl.days[1].id)].count === 2 && fl.cells[cellKey(fl.roles[1].id, fl.days[1].id)].count === 1 && fl.roles.length === 2, "a hire's crew lines: people on each of their days (no Crew Chief added)");
  const cc = { days: [{ id: "x1", date: "2099-04-01", label: "" }], roles: [{ id: "cc", role: "Crew Chief", type: "crew" }], cells: {} };
  ok(chiefRole(cc) === null && chiefRole({ ...cc, cells: { "cc:x1": cell(1, null, null) } })?.id === "cc", "a job has a crew chief only when the role has someone on a day");
  ok(blankPlan("2099-01-01").roles.length === 0 && readPlan("nope").days.length === 0, "a blank plan has no roles (no Crew Chief unless the job needs one); a broken saved plan reads as empty");

  // ── On the Hub ──────────────────────────────────────────────────────────
  const made = { plans: [], entity: null, prod: null };
  try {
    const a = await login(admin.email), m = await login(member.email), f = await login(free.email), cl = await login(client.email);
    ok((await f("/api/crew/plans")).status === 403 && (await cl("/api/crew/plans")).status === 403, "freelancers and clients can't see bookings");
    ok((await send(m, "/api/crew/plans", "POST", { from: "blank", name: "ZZ Plan", start: "2099-03-02" })).status === 403, "Productions-only staff can look but not build");

    let r = await send(a, "/api/crew/plans", "POST", { from: "blank", name: "ZZ Plan get-in", start: "2099-03-02" });
    let d = await json(r);
    ok(r.status === 201 && d.id, "an admin starts a blank booking");
    made.plans.push(d.id);
    const P = `/api/crew/plans/${d.id}`;
    d = await json(await m(P));
    ok(d.plan?.status === "quote" && d.plan.content.days[0].date === "2099-03-02" && d.plan.content.roles.length === 0 && d.canEdit === false, "it opens as a quote with no Crew Chief, and staff can read it");
    const chief = "zzcc1", d1 = d.plan.content.days[0].id;
    const content = { days: [{ id: d1, date: "2099-03-02", label: "Get-in" }, { id: "zzd2", date: "2099-03-03", label: "Fit-up" }], roles: [{ id: chief, role: "Crew Chief", type: "crew" }, { id: "zzr1", role: "ZZ Plan Crew", type: "freelancer" }], cells: { [`${chief}:${d1}`]: cell(1, "08:00", "23:00"), [`zzr1:${d1}`]: cell(4, "08:00", "23:00"), "zzr1:zzd2": cell(3, "08:00", "18:00") } };
    ok((await send(m, P, "PUT", { content })).status === 403, "staff without the Crew area can't change it");
    ok((await send(a, P, "PUT", { status: "booked" })).status === 400 && (await send(a, P, "PUT", { name: " " })).status === 400 && (await send(a, P, "PUT", { content: { ...content, days: [] } })).status === 400, "bad status, name or plan refused");
    ok((await send(a, P, "PUT", { productionId: 99999999 })).status === 400, "links must be real");
    r = await send(a, P, "PUT", { content, status: "pencil", quoted: 1500, notes: "Blacks", wear: "Steel toes" });
    d = await json(r);
    ok(r.status === 200 && d.plan.status === "pencil" && d.plan.summary.shifts === 8 && d.plan.summary.roomNights === 3 && d.plan.checks.length >= 2 && d.plan.wear === "Steel toes", "saved: pencilled, the summary and the rest and long-day checks come back");

    r = await send(a, `${P}/template`, "POST", { name: "ZZ Plan template" });
    d = await json(r);
    ok(r.status === 201 && d.id, "saved as a template");
    made.plans.push(d.id);
    const tplId = d.id;
    ok((await send(a, `${P}/template`, "POST", { name: "ZZ Plan template" })).status === 409, "template names are once each");
    const tp = await db.crewPlan.findUnique({ where: { id: tplId } });
    ok(tp.isTemplate && readPlan(tp.content).days.every(x => x.date === null) && tp.productionId === null, "the template has no dates or links");

    r = await send(a, "/api/crew/plans", "POST", { from: "template", sourceId: tplId, start: "2099-07-01" });
    d = await json(r);
    made.plans.push(d.id);
    let v = (await json(await a(`/api/crew/plans/${d.id}`))).plan;
    ok(r.status === 201 && v.name === "ZZ Plan template" && v.firstDay === "2099-07-01" && v.lastDay === "2099-07-02" && v.summary.shifts === 8, "a new booking from the template, on new dates");
    r = await send(a, "/api/crew/plans", "POST", { from: "copy", sourceId: made.plans[0], start: "2099-08-01" });
    d = await json(r);
    made.plans.push(d.id);
    v = (await json(await a(`/api/crew/plans/${d.id}`))).plan;
    ok(r.status === 201 && v.name === "ZZ Plan get-in (copy)" && v.firstDay === "2099-08-01" && v.startedFrom.includes("copy"), "a copy of a past booking");
    ok((await send(a, "/api/crew/plans", "POST", { from: "template", sourceId: made.plans[0], start: "2099-08-01" })).status === 400 && (await send(a, "/api/crew/plans", "POST", { from: "copy", sourceId: tplId })).status === 400, "a booking isn't a template; a copy needs its first day");

    made.entity = await db.entity.create({ data: { name: "ZZ Plans co", slug: `zz-plans-${Date.now().toString(36)}` } });
    const hire = await db.rentalHire.create({ data: { entityId: made.entity.id, number: `H-ZZP-${Date.now().toString(36)}`, title: "Plans gala", outDate: new Date("2099-09-01"), returnDate: new Date("2099-09-03"), status: "quote", clientName: "Test" } });
    await db.rentalHireCharge.create({ data: { hireId: hire.id, description: "Riggers", crewRole: "Rigger", crewPeople: 2, crewDays: 2, quantity: 4, unitPrice: 250 } });
    ok((await send(a, "/api/crew/plans", "POST", { from: "hire", sourceId: hire.id })).status === 400, "a hire still at quote can't start a booking");
    await db.rentalHire.update({ where: { id: hire.id }, data: { status: "confirmed" } });
    r = await send(a, "/api/crew/plans", "POST", { from: "hire", sourceId: hire.id });
    d = await json(r);
    made.plans.push(d.id);
    v = (await json(await a(`/api/crew/plans/${d.id}`))).plan;
    ok(r.status === 201 && v.hire?.id === hire.id && v.number === hire.number && v.quoted === 1000 && v.summary.shifts === 4 && v.firstDay === "2099-09-01" && v.entity?.id === made.entity.id, "a confirmed hire's crew lines start a booking, with its number and what was quoted");

    // 9 Dec 2026: staff limited to other companies don't see it, unless they're its PM
    const hirePlan = d.id;
    const before = (await db.user.findUnique({ where: { id: member.id }, select: { permissions: true } })).permissions;
    try {
      const p0 = (() => { try { return JSON.parse(before ?? "{}"); } catch { return {}; } })();
      const otherCo = (await db.entity.findFirst({ where: { id: { not: made.entity.id } }, select: { id: true } }))?.id ?? 1;
      await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ ...p0, entityIds: [otherCo] }) } });
      const listed = async () => (await json(await m("/api/crew/plans"))).plans?.some(x => x.id === hirePlan);
      ok(!(await listed()) && (await m(`/api/crew/plans/${hirePlan}`)).status === 404, "someone limited to another company doesn't see the booking");
      await db.crewPlan.update({ where: { id: hirePlan }, data: { pmId: member.id } });
      ok((await listed()) && (await m(`/api/crew/plans/${hirePlan}`)).status === 200, "but its PM always sees it, whichever company it's for");
      await db.crewPlan.update({ where: { id: hirePlan }, data: { pmId: null } });
    } finally {
      await db.user.update({ where: { id: member.id }, data: { permissions: before } });
    }

    made.prod = await db.production.create({ data: { name: "ZZ Plans show", type: "play", status: "planning" } });
    const coster = await db.staffingCoster.create({ data: { productionId: made.prod.id, name: "Get-in", status: "draft", content: JSON.stringify({ days: [{ id: "a", label: "In", date: "2099-10-01" }], notes: null, departments: [], rows: [{ id: "x", deptId: null, position: "Carpenter", crewId: null, name: null, rate: 300, days: { a: 1 } }] }) } });
    ok((await send(a, "/api/crew/plans", "POST", { from: "coster", sourceId: coster.id })).status === 400, "a draft coster can't start a booking");
    await db.staffingCoster.update({ where: { id: coster.id }, data: { status: "signed_off", signedTotal: 300 } });
    r = await send(a, "/api/crew/plans", "POST", { from: "coster", sourceId: coster.id });
    d = await json(r);
    made.plans.push(d.id);
    v = (await json(await a(`/api/crew/plans/${d.id}`))).plan;
    ok(r.status === 201 && v.production?.id === made.prod.id && v.quoted === 300 && v.name === "ZZ Plans show – Get-in" && v.content.roles.some(x => x.role === "Carpenter"), "a signed-off coster starts one too");

    d = await json(await m("/api/crew/plans"));
    ok(d.plans.some(x => x.id === made.plans[0] && x.warnings >= 2 && !("content" in x)) && d.templates.some(x => x.id === tplId && x.days === 2), "the list shows bookings with their checks, and templates");
    ok((await a("/crew/bookings")).status === 200 && (await a(`/crew/bookings/${made.plans[0]}`)).status === 200, "the Bookings pages open");
    ok((await send(m, P, "DELETE")).status === 403 && (await send(a, P, "DELETE")).status === 200 && (await a(P)).status === 404, "an admin deletes a booking");
  } finally {
    await db.crewPlan.deleteMany({ where: { OR: [{ id: { in: made.plans.filter(Boolean) } }, { name: { startsWith: "ZZ Plan" } }] } }).catch(() => {});
    if (made.prod) await db.production.delete({ where: { id: made.prod.id } }).catch(() => {});
    if (made.entity) { await db.rentalHire.deleteMany({ where: { entityId: made.entity.id } }).catch(() => {}); await db.entity.delete({ where: { id: made.entity.id } }).catch(() => {}); }
  }
});
