import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { earnings, monthTabs, readMonth } from "../lib/crewEarningsCore.ts";

// Replacing TeamTrack, stage 3c (7 Dec 2026): Earnings and Expenses in the crew app. Booked days at
// their day rate (their own rate, else the card's), crew pay days, expenses claimed against a booked
// job (with the PM told), taken back until approved. Only their own figures.
// Own test data (example.test), removed at the end. Sends no real email.
export default () => run("crew-app-earnings", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const admin = users[3];
  const json = r => r.json().catch(() => ({}));

  // ── Rules ───────────────────────────────────────────────────────────────
  ok(monthTabs("2026-01-15").join() === "2025-12,2026-01,2026-02" && readMonth("2026-13", "2026-05-02") === "2026-05" && readMonth("2026-04", "2026-05-02") === "2026-04", "month tabs and the month asked for");
  const rules = { cutoffDay: 0, bankHoliday: "before" };
  const shifts = [
    { pickId: 1, job: "A", role: "LX", status: "confirmed", dates: ["2026-12-01", "2026-12-02", "2027-01-04"], dayRate: 200 },
    { pickId: 2, job: "B", role: "Sound", status: "confirmed", dates: ["2026-12-10"], dayRate: null },
    { pickId: 3, job: "C", role: "LX", status: "confirmed", dates: ["2026-11-20"], dayRate: 180 },
  ];
  const claims = [{ date: "2026-12-02", sentAt: "2026-12-03T10:00:00Z", amount: 12.5, status: "submitted" }, { date: null, sentAt: "2026-12-04T10:00:00Z", amount: 30, status: "rejected" }];
  const e = earnings(shifts, claims, "2026-12", "2026-12-05", rules, "crew");
  ok(e.booked === 400 && e.dayCount === 3 && e.noRate === 1 && e.jobs.length === 2, "booked this month at the day rate (a job with no rate counted separately)");
  ok(e.expenses === 12.5 && e.expenseCount === 1, "expenses this month (not a rejected one)");
  ok(e.jobs[0].payDays.join() === "2026-12-18", "1 and 2 Dec are after Fri 4 Dec's cut-off (Sun 29 Nov), so paid on Fri 18 Dec");
  ok(e.next?.payDay === "2026-12-18" && e.next.shiftsFrom === "2026-11-30" && e.next.shiftsTo === "2026-12-13" && e.next.amount === 400 && e.next.days === 3, "next pay day: Fri 18 Dec, shifts 30 Nov to 13 Dec");
  const fl = earnings(shifts, claims, "2026-11", "2026-12-05", rules, "freelancer");
  ok(!fl.crew && fl.next === null && fl.booked === 180 && fl.jobs[0].done && fl.jobs[0].payDays.length === 0, "freelancers: no pay days, finished jobs to invoice");

  // ── On the Hub ──────────────────────────────────────────────────────────
  const tag = crypto.randomBytes(4).toString("hex");
  const email = `crew-earn-${tag}@example.test`;
  const made = { crew: [], plans: [], users: [], rates: [] };
  try {
    const a = await login(admin.email);
    const c = await db.crew.create({ data: { name: "ZZ Earn Ann", discipline: "LX", worksFor: "psg", workerType: "crew", email } });
    const other = await db.crew.create({ data: { name: "ZZ Earn Bob", discipline: "LX", worksFor: "psg", workerType: "crew" } });
    made.crew.push(c.id, other.id);
    await db.crewPersonRate.create({ data: { crewId: c.id, position: "ZZ Earn LX", key: "zz earn lx", dayRate: 0, hourRate: 21 } });

    const inv = await json(await a(`/api/crew/${c.id}/app-invite`, { method: "POST" }));
    const token = inv.link?.split("/").pop();
    const info = await json(await anon(`/api/invites/${token}`));
    const pw = crypto.randomBytes(9).toString("hex");
    await anon(`/api/invites/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw, acceptTerms: true, termsVersion: info.terms?.version }) });
    const u = await db.user.findUnique({ where: { email } });
    if (u) made.users.push(u.id);
    const jar = new Map();
    const keep = res => { for (const ck of res.headers.getSetCookie()) { const [kv] = ck.split(";"); const [k, ...v] = kv.split("="); jar.set(k, v.join("=")); } };
    const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    let r = await fetch(`${BASE}/api/auth/csrf`); keep(r);
    const { csrfToken } = await r.json();
    r = await fetch(`${BASE}/api/auth/callback/credentials`, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded", cookie: cookie() }, body: new URLSearchParams({ csrfToken, email, password: pw, callbackUrl: BASE }) });
    keep(r);
    const me = (path, init = {}) => fetch(BASE + path, { ...init, redirect: "manual", headers: { ...(init.headers || {}), cookie: cookie(), "Content-Type": "application/json" } });

    const now = new Date(), iso = n => new Date(now.getTime() + n * 86_400_000).toISOString().slice(0, 10);
    const d0 = iso(0), d1 = iso(-1);
    const cell = { count: 2, call: "08:00", end: "18:00", split: null, notes: null, kit: null };
    const content = { days: [{ id: "e1", date: d1, label: "" }, { id: "e2", date: d0, label: "" }], roles: [{ id: "er", role: "ZZ Earn LX", type: "crew", kit: null }], cells: { "er:e1": cell, "er:e2": cell } };
    const plan = await db.crewPlan.create({ data: { name: "ZZ Earn job", status: "confirmed", pmId: admin.id, content: JSON.stringify(content) } });
    const pencilPlan = await db.crewPlan.create({ data: { name: "ZZ Earn pencil", status: "confirmed", content: JSON.stringify(content) } });
    made.plans.push(plan.id, pencilPlan.id);
    const tok = n => `zzearn${n}${Date.now()}abcdefghijklmnop`;
    const mine = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "er", crewId: c.id, dayIds: JSON.stringify(["e1", "e2"]), status: "confirmed", toldAt: new Date(), token: tok(1) } });
    const pencil = await db.crewPlanPick.create({ data: { planId: pencilPlan.id, roleId: "er", crewId: c.id, dayIds: JSON.stringify(["e1"]), status: "pencil", toldAt: new Date(), token: tok(2) } });
    const bobs = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "er", crewId: other.id, dayIds: JSON.stringify(["e1"]), status: "confirmed", toldAt: new Date(), token: tok(3) } });

    ok((await a("/api/crew-app/earnings")).status === 403 && (await a("/api/crew-app/expenses")).status === 403, "earnings and expenses are for crew logins only");
    // Both days in the same month, unless today is the 1st: look at each day's month
    const months = [...new Set([d1, d0].map(x => x.slice(0, 7)))];
    let total = 0, days = 0, first = null;
    for (const m of months) { const x = await json(await me(`/api/crew-app/earnings?month=${m}`)); total += x.booked ?? 0; days += x.dayCount ?? 0; first ??= x; }
    ok(total === 378 && days === 2, "booked: two 10-hour days (less the unpaid hour's break) at their own hourly rate (£21), not the pencil");
    ok(first?.crew === true && first.jobs.every(j => j.job === "ZZ Earn job") && Array.isArray(first.months) && first.next?.payDay, "crew: by job, and the next pay day");
    ok(!JSON.stringify(first).includes("ZZ Earn Bob"), "only their own figures");

    // Expenses
    let x = await json(await me("/api/crew-app/expenses"));
    ok(x.shifts?.length === 1 && x.shifts[0].pickId === mine.id && typeof x.mileRate === "number", "they can claim against their booked job (not a pencil)");
    ok((await me("/api/crew-app/expenses", { method: "POST", body: JSON.stringify({ pickId: pencil.id, kind: "mileage", fromPlace: "A", toPlace: "B", miles: 10 }) })).status === 400, "not against a pencil");
    ok((await me("/api/crew-app/expenses", { method: "POST", body: JSON.stringify({ pickId: bobs.id, kind: "mileage", fromPlace: "A", toPlace: "B", miles: 10 }) })).status === 400, "not against someone else's place");
    ok((await me("/api/crew-app/expenses", { method: "POST", body: JSON.stringify({ pickId: mine.id, kind: "train", description: "London to Leeds", amount: 40 }) })).status === 400, "a train fare needs a receipt");
    const sent = await me("/api/crew-app/expenses", { method: "POST", body: JSON.stringify({ pickId: mine.id, kind: "mileage", fromPlace: "Home", toPlace: "Venue", miles: 10, returnTrip: true, date: d1 }) });
    x = await json(sent);
    const row = await db.crewExpense.findFirst({ where: { crewId: c.id } });
    ok(sent.status === 201 && x.claims?.length === 1 && x.claims[0].job === "ZZ Earn job" && row?.pickId === mine.id && row.shift === "ZZ Earn LX" && row.amount === Math.round(20 * x.mileRate * 100) / 100, "mileage claimed on the job, worked out at the Hub's rate");
    ok(!!(await db.notification.findFirst({ where: { userId: admin.id, kind: "crew_expense_sent", title: { contains: "ZZ Earn Ann" } } })), "the booking's PM is told");
    const staff = await json(await a("/api/crew-expenses"));
    ok(JSON.stringify(staff).includes("ZZ Earn Ann"), "it's waiting on the Crew expenses page");
    await db.crewExpense.update({ where: { id: row.id }, data: { status: "approved" } });
    ok((await me(`/api/crew-app/expenses?id=${row.id}`, { method: "DELETE" })).status === 409, "can't take back an approved one");
    await db.crewExpense.update({ where: { id: row.id }, data: { status: "submitted" } });
    ok((await me(`/api/crew-app/expenses?id=${row.id}`, { method: "DELETE" })).status === 200 && !(await db.crewExpense.findUnique({ where: { id: row.id } })), "takes one back before it's checked");
    for (const p of ["/crew-app/earnings", "/crew-app/expenses"]) ok((await me(p)).status === 200, `${p} opens`);
  } finally {
    await db.notification.deleteMany({ where: { kind: "crew_expense_sent", title: { contains: "ZZ Earn Ann" } } }).catch(() => {});
    await db.crewExpense.deleteMany({ where: { crewId: { in: made.crew } } }).catch(() => {});
    await db.crewPlan.deleteMany({ where: { OR: [{ id: { in: made.plans } }, { name: { startsWith: "ZZ Earn " } }] } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    await db.userInvite.deleteMany({ where: { email } }).catch(() => {});
    await db.termsAcceptance.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
