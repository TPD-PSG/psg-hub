import { run } from "./lib.mjs";
import { leaveDays, leaveFields, leaveYear, allowanceSummary } from "../lib/leave.ts";
import { planDays, layoutRow, clashesWith, clashSentence, mondayOf } from "../lib/planner.ts";

// Resource planning (Dec 2026): holidays and leave (a named approver per person, else the admins;
// an allowance in days with half days, bank holidays not counted), the resource planner (staff and the
// freelancers booked those weeks) and clash warnings that warn and then let you carry on.
export default () => run("resource-planning", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);

  // ── The rules ──────────────────────────────────────────────────────────────
  ok(leaveDays({ startDate: "2026-12-14", endDate: "2026-12-18" }) === 5, "a working week is 5 days");
  ok(leaveDays({ startDate: "2026-12-21", endDate: "2026-12-31" }) === 7, "Christmas and the Boxing Day bank holiday (Mon 28th) aren't counted, nor weekends");
  ok(leaveDays({ startDate: "2026-12-14", endDate: "2026-12-14", startHalf: true }) === 0.5 && leaveDays({ startDate: "2026-12-14", endDate: "2026-12-15", startHalf: true }) === 1.5, "half days count as a half");
  ok("error" in leaveFields({}) && "error" in leaveFields({ startDate: "2026-12-15", endDate: "2026-12-14" }) && "error" in leaveFields({ startDate: "2026-12-14", startHalf: true, endHalf: true }), "leave needs a first day, an end after it, and one half for half a day");
  ok("error" in leaveFields({ startDate: "2026-12-19", endDate: "2026-12-20" }) && "error" in leaveFields({ startDate: "2026-12-25" }), "weekends and bank holidays alone aren't leave");
  ok("error" in leaveFields({ startDate: "2026-12-14", kind: "sabbatical" }) && leaveFields({ startDate: "2026-12-14", kind: "toil" }).data?.days === 1, "the kinds are fixed");
  const y = leaveYear("2026-03-10", 4);
  ok(y.from === "2025-04-01" && y.to === "2026-03-31", "a leave year starting in April runs April to March");
  const sum = allowanceSummary(20, [
    { kind: "holiday", status: "approved", startDate: "2026-02-02", endDate: "2026-02-06" },
    { kind: "holiday", status: "pending", startDate: "2026-03-02", endDate: "2026-03-02", startHalf: true },
    { kind: "toil", status: "approved", startDate: "2026-04-06", endDate: "2026-04-10" },
    { kind: "holiday", status: "declined", startDate: "2026-05-04", endDate: "2026-05-08" },
  ], { from: "2026-01-01", to: "2026-12-31" });
  ok(sum.approved === 5 && sum.pending === 0.5 && sum.left === 14.5, "holiday taken and waiting both come off the allowance; time off in lieu and declined don't");

  const days = planDays("2026-12-16", 2);
  ok(days.length === 14 && days[0] === "2026-12-14" && mondayOf("2026-12-20") === "2026-12-14", "the planner starts on a Monday, a week at a time");
  const show = (id, from, to, group) => ({ id, kind: "show", label: id, from, to, group });
  const leave = { id: "lv", kind: "leave", label: "Holiday", from: "2026-12-17", to: "2026-12-18", group: "lv1", pending: true };
  const row = layoutRow([show("Hamlet", "2026-12-14", "2026-12-16", "p1"), show("Hamlet tech", "2026-12-15", "2026-12-15", "p1"), show("Oliver", "2026-12-16", "2026-12-17", "p2"), leave], days);
  ok(JSON.stringify(row.clash) === "[2,3]", "clashes: two shows on one day, and work on a day off; two bookings on one show don't clash");
  ok(row.lanes >= 2 && row.bars.find(b => b.item.id === "lv").lane === 0, "things on the same days sit in lanes, leave on top");
  const runItem = { id: "c", kind: "crew", label: "Get-in", from: "2026-12-14", to: "2026-12-18", days: ["2026-12-14", "2026-12-18"], group: "j1" };
  ok(layoutRow([runItem], days).bars.length === 2, "a run of days with a gap is two bars");
  const cl = clashesWith(show("new", "2026-12-16", "2026-12-18", "p3"), [show("Hamlet", "2026-12-14", "2026-12-16", "p1"), show("Same show", "2026-12-17", "2026-12-17", "p3"), leave]);
  ok(cl.length === 2 && cl[0].label === "Hamlet" && cl[0].days === 1 && cl[1].kind === "leave" && cl[1].days === 2, "a new booking clashes with other jobs and leave on its days, not its own show");
  ok(clashesWith(runItem, [show("Mid", "2026-12-15", "2026-12-17", "p9")]).length === 0, "a run of days only clashes on its own days");
  ok(clashSentence("Ann", cl) === "Ann is already on Hamlet 16 Dec, and off (holiday, waiting for approval) 17 Dec to 18 Dec.", "the warning reads as a sentence");

  // ── Through the API ────────────────────────────────────────────────────────
  // Dates here are a clear Monday-to-Friday fortnight at least four weeks ahead (no bank holidays), so
  // "leave that hasn't started" stays true whatever day the tests run. D(n) is n days after that Monday.
  const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  let base = mondayOf(addDays(new Date().toISOString().slice(0, 10), 28));
  while (leaveDays({ startDate: base, endDate: addDays(base, 11) }) !== 10) base = addDays(base, 7);
  const D = n => addDays(base, n);
  const [free, , member, admin] = users;
  const m = await login(member.email), a = await login(admin.email), f = await login(free.email);
  const json = r => r.json();
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const prods = [], crewIds = [];
  try {
    await db.user.update({ where: { id: member.id }, data: { leaveApproverId: admin.id, leaveAllowance: 20 } });
    ok((await f("/api/leave")).status >= 403 && (await f("/api/planner")).status >= 403, "freelancers have no holidays page or planner");

    let r = await send(m, "/api/leave", "POST", { startDate: `${D(0)}`, endDate: `${D(4)}`, note: "Family" });
    let j = await json(r);
    ok(r.status === 201 && j.request.status === "pending" && j.request.days === 5, "a member asks for a week off; it waits for their approver");
    ok(j.summary.allowance === 20 && j.summary.pending === 5 && j.summary.left === 15, "it comes off what they have left while it waits");
    const reqId = j.request.id;
    ok((await db.notification.count({ where: { userId: admin.id, kind: "leave_request" } })) === 1, "their named approver is told");
    ok((await send(m, "/api/leave", "POST", { startDate: `${D(2)}` })).status === 409, "they can't ask twice for the same days");
    ok((await send(m, `/api/leave/${reqId}`, "PATCH", { action: "approve" })).status >= 403, "they can't approve their own");
    j = await json(await a("/api/leave?tab=approve"));
    ok(j.waiting.some(w => w.id === reqId), "the approver sees it waiting");
    r = await send(a, `/api/leave/${reqId}`, "PATCH", { action: "approve" });
    ok(r.ok && (await json(r)).status === "approved", "the approver approves it");
    ok((await db.notification.count({ where: { userId: member.id, kind: "leave_decided" } })) === 1, "and the member is told");
    ok((await send(a, `/api/leave/${reqId}`, "PATCH", { action: "decline" })).status === 409 || (await db.leaveRequest.findUnique({ where: { id: reqId } })).status === "approved", "a decided request can't be decided again");
    j = await json(await m("/api/leave"));
    // The page shows this leave year; the test's dates may fall in next year's, which then has it all left
    const thisYear = D(0) >= j.year.from && D(0) <= j.year.to;
    ok(j.requests.some(q => q.id === reqId && q.status === "approved") && (thisYear ? j.summary.approved === 5 && j.summary.left === 15 : j.summary.approved === 0 && j.summary.left === 20) && j.approver === admin.email.split("@")[0], "my leave shows it approved, what's left, and who approves");

    // Clash warnings on a staff assignment: warn, then let them carry on
    const p1 = await db.production.create({ data: { name: "Zz Planner Hamlet", type: "play", status: "planning" } }); prods.push(p1.id);
    const p2 = await db.production.create({ data: { name: "Zz Planner Oliver", type: "play", status: "planning" } }); prods.push(p2.id);
    r = await send(a, "/api/staff-assignments", "POST", { userId: member.id, productionId: p1.id, startDate: `${D(2)}`, endDate: `${D(7)}` });
    j = await json(r);
    ok(r.status === 409 && j.clash && j.clashes[0].kind === "leave" && j.clashes[0].days === 3 && /is already off \(holiday\)/.test(j.error), "putting them on a show in their holiday warns of the clash");
    ok(!(await db.staffAssignment.count({ where: { productionId: p1.id } })), "and books nothing yet");
    r = await send(a, "/api/staff-assignments", "POST", { userId: member.id, productionId: p1.id, startDate: `${D(2)}`, endDate: `${D(7)}`, confirmClash: true });
    const sa1 = await json(r);
    ok(r.ok && sa1.id, "booking anyway goes ahead");
    r = await send(a, "/api/staff-assignments", "POST", { userId: member.id, productionId: p2.id, startDate: `${D(7)}`, endDate: `${D(8)}` });
    j = await json(r);
    ok(r.status === 409 && j.clashes.length === 1 && j.clashes[0].label === "Zz Planner Hamlet" && j.clashes[0].from === `${D(7)}`, "two shows on the same day clash");
    r = await send(a, "/api/staff-assignments", "POST", { userId: member.id, productionId: p1.id, startDate: `${D(8)}`, endDate: `${D(9)}` });
    ok(r.ok, "a second stint on the same show isn't a clash");
    // The planner shows it all, with the clash days
    j = await json(await a(`/api/planner?from=${D(2)}&weeks=2`));
    const me = j.staff.find(s => s.id === member.id);
    ok(j.days[0] === `${D(0)}` && j.days.length === 14 && me && me.items.filter(i => i.kind === "show").length === 2 && me.items.some(i => i.kind === "leave" && !i.pending), "the planner has the member's two stints and their holiday");
    ok(JSON.stringify(layoutRow(me.items, j.days).clash) === "[2,3,4]", "their clash days are the 16th to the 18th");
    ok(!me.items.find(i => i.kind === "leave").note, "the planner doesn't show leave notes");
    // Cancelling holiday that hasn't started
    r = await send(m, `/api/leave/${reqId}`, "PATCH", { action: "cancel" });
    ok(r.ok && (await db.leaveRequest.findUnique({ where: { id: reqId } })).status === "cancelled", "they can cancel approved leave that hasn't started");
    r = await send(a, `/api/staff-assignments/${sa1.id}`, "PUT", { userId: member.id, productionId: p1.id, startDate: `${D(2)}`, endDate: `${D(7)}` });
    ok(r.ok, "an assignment doesn't clash with itself when it's changed");

    // Freelance crew: on a show's crew, and booked on a crew job
    const c = await db.crew.create({ data: { name: "Zz Planner Rigger", discipline: "Rigging", email: "zz-planner-rigger@example.test" } }); crewIds.push(c.id);
    r = await send(a, `/api/productions/${p1.id}/crew`, "POST", { crewId: c.id, role: "Rigger", startDate: `${D(0)}`, endDate: `${D(2)}` });
    const pc1 = await json(r);
    ok(r.status === 201, "a freelancer goes on a show's crew");
    r = await send(a, `/api/productions/${p2.id}/crew`, "POST", { crewId: c.id, role: "Rigger", startDate: `${D(2)}`, endDate: `${D(3)}` });
    j = await json(r);
    ok(r.status === 409 && j.clash && j.clashes[0].label === "Zz Planner Hamlet (Rigger)" && /Zz Planner Rigger is already on/.test(j.error), "putting them on another show the same day warns");
    r = await send(a, `/api/productions/${p2.id}/crew`, "POST", { crewId: c.id, role: "Rigger", startDate: `${D(2)}`, endDate: `${D(3)}`, confirmClash: true });
    ok(r.status === 201, "and books anyway when asked");
    r = await send(a, `/api/production-crew/${pc1.id}`, "PUT", { role: "Rigger", startDate: `${D(0)}`, endDate: `${D(1)}` });
    ok(r.ok, "moving them off the clash days saves without a warning");
    const job = await db.crewJob.create({ data: { productionId: p1.id, role: "Get-out crew", date: new Date(`${D(3)}T00:00:00Z`), places: 1 } });
    const offer = await db.crewOffer.create({ data: { jobId: job.id, crewId: c.id, token: `zz-planner-${Date.now()}`, status: "available" } });
    r = await send(a, `/api/crew-offers/${offer.id}`, "PATCH", { action: "book", tell: false });
    j = await json(r);
    ok(r.status === 409 && j.clash && j.clashes[0].label === "Zz Planner Oliver (Rigger)" && (await db.crewOffer.findUnique({ where: { id: offer.id } })).status === "available", "booking them on a crew job the day they're on another show warns, and books nothing yet");
    r = await send(a, `/api/crew-offers/${offer.id}`, "PATCH", { action: "book", tell: false, confirmClash: true });
    ok(r.ok && (await db.crewOffer.findUnique({ where: { id: offer.id } })).status === "booked", "booking anyway books them");
    j = await json(await a(`/api/planner?from=${D(0)}&weeks=1`));
    const rig = j.crew.find(x => x.id === c.id);
    ok(rig && rig.sub === "Rigging" && rig.items.length === 3 && rig.items.some(i => i.kind === "crew" && i.label === "Zz Planner Hamlet"), "the planner lists the freelancer booked that week with their shows and the crew job");
    ok(!(await json(await a(`/api/planner?from=${D(70)}&weeks=1`))).crew.some(x => x.id === c.id), "freelancers not booked in the weeks shown aren't listed");
  } finally {
    await db.crewOffer.deleteMany({ where: { crewId: { in: crewIds } } });
    await db.crewJob.deleteMany({ where: { productionId: { in: prods } } });
    await db.productionCrew.deleteMany({ where: { crewId: { in: crewIds } } });
    await db.staffAssignment.deleteMany({ where: { productionId: { in: prods } } });
    await db.production.deleteMany({ where: { id: { in: prods } } });
    await db.crew.deleteMany({ where: { id: { in: crewIds } } });
    const ids = users.map(u => u.id).filter(Boolean);
    await db.leaveRequest.deleteMany({ where: { userId: { in: ids } } });
    await db.notification.deleteMany({ where: { userId: { in: ids }, kind: { in: ["leave_request", "leave_decided"] } } });
    await db.user.updateMany({ where: { id: { in: ids } }, data: { leaveApproverId: null, leaveAllowance: null } });
  }
});
