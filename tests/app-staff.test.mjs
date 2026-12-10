import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { addDays, dueWords, isMyPlan, mondayOf, needLine, weekDays } from "../lib/staffAppCore.ts";

// PSG Hub phone app, stage 5 (9 Dec 2026): PMs and the office, every day. What needs you (times to confirm,
// crew answers, places to fill, invoices, holiday, tasks), Approve (each list only for who can act on it, the
// decision through the Hub's own route), your crew bookings and today's crew, picking and asking from the
// phone, worked times, my tasks (status only; sign-off goes to its person), my week, and a queued tick
// replayed later. Own test data (example.test), removed at the end. No email is configured locally.
export default () => run("app-staff", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const IP = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`; // its own address for the phone sign-in limit (30 per 15 minutes): CI runs the whole suite from one
  const json = r => r.json().catch(() => ({}));
  const sha = s => crypto.createHash("sha256").update(s).digest("hex");
  const iso = n => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  // Sam's holiday: the first weekday 30+ days ahead (a weekend day counts 0 days and is refused, so leaveDay failed on some days)
  const leaveDay = (() => { for (let n = 30; ; n++) { const d = new Date(Date.now() + n * 86_400_000); if (d.getUTCDay() % 6 !== 0) return iso(n); } })();

  // ── Rules ───────────────────────────────────────────────────────────────
  ok(mondayOf("2026-12-09") === "2026-12-07" && mondayOf("2026-12-13") === "2026-12-07" && mondayOf("2026-12-07") === "2026-12-07", "the week starts on the Monday");
  ok(weekDays("2026-12-28").length === 7 && weekDays("2026-12-28")[6] === "2027-01-03" && addDays("2026-12-31", 1) === "2027-01-01", "seven days, across the year end");
  ok(isMyPlan({ pmId: 5, createdById: 9 }, 5) && isMyPlan({ pmId: null, createdById: 5 }, 5) && !isMyPlan({ pmId: 9, createdById: 5 }, 5), "a booking is mine as its PM, or made by me with no PM named");
  ok(needLine("times", 0) === null && needLine("invoices", 1).title === "1 supplier invoice to approve" && needLine("invoices", 3).title === "3 supplier invoices to approve" && needLine("leave", 2).to === "/approve?tab=leave", "Today's lines: none when nothing waits, counted, linked to the right list");
  ok(dueWords("2026-12-01", "2026-12-09") === "Late" && dueWords("2026-12-09", "2026-12-09") === "Due today" && dueWords("2026-12-10", "2026-12-09") === null && dueWords(null, "x") === null, "a task is late, due today, or neither");

  const admin = users.find(u => u.role === "admin");
  const a = await login(admin.email);
  const tag = crypto.randomBytes(4).toString("hex");
  const patEmail = `app-staff-pat-${tag}@example.test`, samEmail = `app-staff-sam-${tag}@example.test`, crewEmail = `app-staff-crew-${tag}@example.test`;
  const made = { users: [], crew: [], plans: [], invoices: [], tasks: [], leave: [] };
  const emails = [patEmail, samEmail, crewEmail];
  try {
    // Pat: a PM with Productions, Crew and Tasks (no Finance); Sam: asks Pat for holiday
    const pat = await db.user.create({ data: { email: patEmail, name: "ZZ Staff Pat", role: "member", passwordHash: "x", permissions: JSON.stringify({ modules: ["productions", "crew", "tasks"], allProductions: true }) } });
    const sam = await db.user.create({ data: { email: samEmail, name: "ZZ Staff Sam", role: "member", passwordHash: "x", leaveApproverId: pat.id, permissions: JSON.stringify({ modules: ["productions"], allProductions: false }) } });
    const cu = await db.user.create({ data: { email: crewEmail, name: "ZZ Staff Crew", role: "crew", passwordHash: "x", permissions: JSON.stringify({ modules: [], allProductions: false, entityIds: [] }) } });
    made.users.push(pat.id, sam.id, cu.id);
    const ann = await db.crew.create({ data: { name: `ZZ Staff Ann ${tag}`, email: `ann-${tag}@example.test`, discipline: "Carpenter", worksFor: "psg", workerType: "freelancer" } });
    const bob = await db.crew.create({ data: { name: `ZZ Staff Bob ${tag}`, email: `bob-${tag}@example.test`, discipline: "Carpenter", worksFor: "psg", workerType: "freelancer" } });
    const cal = await db.crew.create({ data: { name: `ZZ Staff Cal ${tag}`, discipline: "Carpenter", worksFor: "psg", workerType: "crew", userId: cu.id } });
    made.crew.push(ann.id, bob.id, cal.id);

    // Phones signed in
    const phone = async (email, code) => {
      await db.appSignInCode.create({ data: { email, codeHash: sha(`${email}:${code}`), expiresAt: new Date(Date.now() + 600_000) } });
      const v = await json(await fetch(`${BASE}/api/app/v1/auth/verify`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": IP }, body: JSON.stringify({ email, code, app: "psg", deviceName: "Test phone", platform: "ios" }) }));
      return (path, body, method) => fetch(BASE + path, { method: method ?? (body ? "POST" : "GET"), redirect: "manual", headers: { Authorization: `Bearer ${v.token}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    };
    const p = await phone(patEmail, "246801"), s = await phone(samEmail, "246802"), c = await phone(crewEmail, "246803");

    // Pat's crew booking: yesterday and today, two carpenters needed, Cal booked (clocked in today, queried yesterday's times)
    const content = { days: [{ id: "d1", date: iso(-1), label: "Get-in" }, { id: "d2", date: iso(0), label: "Show" }], roles: [{ id: "rc", role: "Carpenter", type: "freelancer", kit: null }], cells: { "rc:d1": { count: 2, call: "08:00", end: "18:00", split: null, notes: null, kit: null }, "rc:d2": { count: 2, call: "08:00", end: "18:00", split: null, notes: null, kit: null } } };
    const plan = await db.crewPlan.create({ data: { name: `ZZ Staff booking ${tag}`, status: "confirmed", pmId: pat.id, content: JSON.stringify(content) } });
    const other = await db.crewPlan.create({ data: { name: `ZZ Staff not mine ${tag}`, status: "confirmed", pmId: admin.id, content: JSON.stringify(content) } });
    made.plans.push(plan.id, other.id);
    const pick = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "rc", crewId: cal.id, dayIds: JSON.stringify(["d1", "d2"]), status: "confirmed", toldAt: new Date(), answer: "accepted", answeredAt: new Date(), token: `zzstaff${tag}pickabcdefghijkl` } });
    await db.crewPickTime.create({ data: { pickId: pick.id, date: iso(-1), call: "08:00", end: "20:00", status: "queried", note: "Get-out ran over" } });
    await db.crewClock.create({ data: { pickId: pick.id, date: iso(0), inAt: new Date(), inTime: "08:00" } });

    // An invoice for Pat to approve; a task late and one needing the admin's sign-off
    const inv = await db.companyInvoice.create({ data: { type: "purchase", description: "ZZ timber", party: `ZZ Staff Timber ${tag}`, netAmount: 100, vatAmount: 20, status: "received", approval: "waiting", approverId: pat.id } });
    const notMine = await db.companyInvoice.create({ data: { type: "purchase", description: "ZZ paint", party: `ZZ Staff Paint ${tag}`, netAmount: 50, vatAmount: 10, status: "received", approval: "waiting", approverId: admin.id } });
    made.invoices.push(inv.id, notMine.id);
    const late = await db.task.create({ data: { title: `ZZ Staff late task ${tag}`, status: "todo", assigneeUserId: pat.id, dueDate: new Date(`${iso(-1)}T12:00:00Z`) } });
    const signed = await db.task.create({ data: { title: `ZZ Staff sign-off task ${tag}`, status: "todo", assigneeUserId: pat.id, requiresSignoff: true, signoffUserId: admin.id, dueDate: new Date(`${iso(1)}T12:00:00Z`) } });
    made.tasks.push(late.id, signed.id);

    // Sam asks Pat for a day off
    let r = await s("/api/leave", { kind: "holiday", startDate: leaveDay, endDate: leaveDay, note: "ZZ dentist" });
    const leave = (await json(r)).request;
    if (leave?.id) made.leave.push(leave.id);
    ok(r.status === 201 && leave?.status === "pending", "Sam books holiday in the app: it waits for Pat");

    // ── What needs you ────────────────────────────────────────────────────
    let t = await json(await p("/api/staff-app/today"));
    const need = k => t.needs?.find(n => n.kind === k)?.count ?? 0;
    ok(need("times") >= 1 && need("answers") >= 1 && need("places") >= 1 && need("invoices") >= 1 && need("leave") >= 1 && need("tasks") >= 1, "Today: queried times, a crew answer, a place to fill, an invoice, Sam's holiday and a late task");
    ok(t.todayCrew?.some(x => x.planId === plan.id && x.people === 1 && x.clockedIn === 1) && !t.todayCrew?.some(x => x.planId === other.id), "today's crew: Pat's booking, one on and clocked in (not other people's bookings)");
    ok(t.tasksToday?.some(x => x.id === late.id && x.dueWords === "Late"), "the late task shows on Today");

    // ── Approve ───────────────────────────────────────────────────────────
    let ap = await json(await p("/api/staff-app/approve"));
    ok(ap.can?.invoices && !ap.can.pos && !ap.can.expenses && ap.can.leave && ap.can.times && ap.pos.length === 0 && ap.expenses.length === 0, "Pat (no Finance) sees invoices, holiday and times, not POs or staff expenses");
    ok(ap.invoices.some(x => x.id === inv.id && x.gross === 120) && !ap.invoices.some(x => x.id === notMine.id), "only invoices Pat is the budget owner for");
    ok(ap.leave.some(x => x.id === leave.id && x.who === "ZZ Staff Sam" && x.days === 1), "Sam's holiday is Pat's to answer");
    const tm = ap.times.find(x => x.planId === plan.id);
    ok(tm?.queried.length === 1 && tm.queried[0].note === "Get-out ran over" && tm.queried[0].worked.end === "20:00", "queried times show what they say and why");
    const ad = await json(await a("/api/staff-app/approve"));
    ok(ad.can?.pos && ad.can.expenses && ad.invoices.some(x => x.id === notMine.id), "an admin sees POs and expenses too, and their own invoices");
    ok((await s("/api/staff-app/approve").then(json)).leave?.length === 0, "Sam has nobody's holiday to answer");

    r = await p(`/api/invoice-approvals/${inv.id}`, { action: "approve" });
    ok(r.status === 200 && (await db.companyInvoice.findUnique({ where: { id: inv.id } })).approval === "approved", "Pat approves the invoice from the phone (the Hub's own route)");
    ok((await p(`/api/invoice-approvals/${notMine.id}`, { action: "approve" })).status === 403, "…but not one that isn't theirs");
    r = await p(`/api/leave/${leave.id}`, { action: "approve" }, "PATCH");
    ok(r.status === 200 && (await db.leaveRequest.findUnique({ where: { id: leave.id } })).status === "approved", "Pat approves Sam's holiday");
    const told = await db.notification.findFirst({ where: { userId: sam.id, kind: "leave_decided" } });
    ok(!!told, "…and Sam is told");

    // ── Crew bookings ─────────────────────────────────────────────────────
    let b = await json(await p("/api/staff-app/bookings"));
    const mine = b.bookings?.find(x => x.id === plan.id);
    ok(b.canEdit && mine?.open === 2 && mine.answers === 1 && mine.booked === 1 && !b.bookings.some(x => x.id === other.id), "Crew tab: Pat's booking with 2 places to fill and 1 new answer (not other people's)");
    let cands = await json(await p(`/api/crew/plans/${plan.id}/candidates?roleId=rc`));
    ok(cands.people?.some(x => x.id === ann.id && x.doesRole) && cands.people.some(x => x.id === cal.id && x.picked), "who could fill it: carpenters, Cal already picked");
    r = await p(`/api/crew/plans/${plan.id}/availability`, { roleId: "rc", crewIds: [ann.id, bob.id], note: "ZZ test" });
    const asks = await db.crewAvailAsk.count({ where: { planId: plan.id } });
    ok(r.status === 200 && asks === 2, "ask two people if they're free from the phone");
    r = await p(`/api/crew/plans/${plan.id}/people`, { roleId: "rc", crewId: ann.id });
    const annPick = (await json(r)).picks?.find(x => x.crewId === ann.id);
    ok(r.status === 201 && annPick?.status === "quote", "pick Ann for all the role's days");
    r = await p(`/api/crew/plans/${plan.id}/send`, { as: "pencil", pickIds: [annPick.id] });
    ok(r.status === 200 && (await db.crewPlanPick.findUnique({ where: { id: annPick.id } })).status === "pencil", "send Ann a pencil");
    ok((await s(`/api/crew/plans/${plan.id}/send`, { as: "pencil", pickIds: [annPick.id] })).status === 403, "Sam (no Crew area) can't send");

    // ── Worked times ──────────────────────────────────────────────────────
    r = await p(`/api/crew/plans/${plan.id}/times`, { pickId: pick.id, date: iso(-1), call: "08:00", end: "19:00" });
    const row = await db.crewPickTime.findUnique({ where: { pickId_date: { pickId: pick.id, date: iso(-1) } } });
    ok(r.status === 200 && row.status === "confirmed" && row.end === "19:00" && row.confirmedById === pat.id, "Pat settles the queried day at 08:00–19:00");
    ap = await json(await p("/api/staff-app/approve"));
    ok(!ap.times.find(x => x.planId === plan.id)?.queried.length, "…and it's off the queried list");

    // ── My tasks ──────────────────────────────────────────────────────────
    let tk = await json(await p("/api/staff-app/tasks"));
    ok(tk.mine?.some(x => x.id === late.id && x.dueWords === "Late") && tk.mine.some(x => x.id === signed.id && x.needsSignoff), "my tasks: the late one, and one needing sign-off");
    r = await p("/api/staff-app/tasks", { taskId: late.id, do: "done" });
    let row2 = await db.task.findUnique({ where: { id: late.id } });
    ok(r.status === 200 && row2.status === "done" && row2.doneByName === "ZZ Staff Pat" && row2.title === `ZZ Staff late task ${tag}` && row2.assigneeUserId === pat.id, "tick it done: who and when, nothing else changed");
    r = await p("/api/staff-app/tasks", { taskId: signed.id, do: "done" });
    row2 = await db.task.findUnique({ where: { id: signed.id } });
    const signNote = await db.notification.findFirst({ where: { userId: admin.id, kind: "signoff_needed", body: signed.title } });
    ok((await json(r)).status === "awaiting_signoff" && row2.status === "awaiting_signoff" && !!signNote, "a task needing sign-off goes to its sign-off person, who's told");
    ok((await p("/api/staff-app/tasks", { taskId: signed.id, do: "signoff" })).status === 403, "Pat can't sign off their own");
    const at = await json(await a("/api/staff-app/tasks"));
    ok(at.signoff?.some(x => x.id === signed.id), "the admin sees it waiting for their sign-off");
    r = await a("/api/staff-app/tasks", { method: "POST", body: JSON.stringify({ taskId: signed.id, do: "signoff" }) });
    row2 = await db.task.findUnique({ where: { id: signed.id } });
    ok(r.status === 200 && row2.status === "done" && !!row2.signoffAt, "…and signs it off");
    ok((await s("/api/staff-app/tasks", { taskId: late.id, do: "undo" })).status === 403, "someone else can't take the tick off");

    // A tick with no signal, replayed later through sync, once
    await db.task.update({ where: { id: late.id }, data: { status: "todo", doneByName: null, doneAt: null } });
    const key = `zzstaff-${tag}`;
    const sync = () => p("/api/app/v1/sync", { key, method: "POST", path: "/api/staff-app/tasks", json: { taskId: late.id, do: "done" } });
    const s1 = await json(await sync()), s2 = await json(await sync());
    ok(s1.status === 200 && s2.replayed === true && (await db.task.findUnique({ where: { id: late.id } })).status === "done", "a tick kept with no signal is sent later, once");

    // ── My week ───────────────────────────────────────────────────────────
    let w = await json(await p(`/api/staff-app/week?from=${iso(0)}`));
    const today = w.days?.find(x => x.date === iso(0));
    ok(w.days?.length === 7 && w.monday === mondayOf(iso(0)) && today?.items.some(x => x.kind === "booking" && x.planId === plan.id), "my week: seven days from Monday, with my crew booking");
    w = await json(await p("/api/staff-app/week?from=2026-12-30"));
    ok(w.monday === "2026-12-28" && w.days[0].items[0]?.kind === "bank", "bank holidays show");
    w = await json(await s(`/api/staff-app/week?from=${leaveDay}`));
    ok(w.days?.find(x => x.date === leaveDay)?.items.some(x => x.kind === "leave"), "Sam's approved holiday is in Sam's week");

    // ── Who can use it ────────────────────────────────────────────────────
    ok((await c("/api/staff-app/today")).status !== 200 && (await c("/api/staff-app/approve")).status !== 200, "a crew login can't open the staff lists");
    ok((await fetch(`${BASE}/api/staff-app/today`, { redirect: "manual" })).status !== 200, "signed out: refused");
  } finally {
    await db.crewPlan.deleteMany({ where: { id: { in: made.plans } } }).catch(() => {});
    await db.purchaseOrder.deleteMany({ where: { crewPlanId: { in: made.plans } } }).catch(() => {});
    await db.companyInvoice.deleteMany({ where: { id: { in: made.invoices } } }).catch(() => {});
    await db.task.deleteMany({ where: { id: { in: made.tasks } } }).catch(() => {});
    await db.leaveRequest.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    await db.appSignInCode.deleteMany({ where: { email: { in: emails } } }).catch(() => {});
    await db.notification.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.notification.deleteMany({ where: { userId: admin.id, OR: [{ body: { contains: tag } }, { title: { contains: tag } }] } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
