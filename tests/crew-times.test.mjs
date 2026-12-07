import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { pickDays, readWorked, workedHours, sameTimes } from "../lib/crewTimesCore.ts";

// Replacing TeamTrack, stage 4b part 1 (7 Dec 2026): worked times. Crew check each worked day in the
// app ("Times are right", or a query with their times and why: the PM is told); the PM confirms each
// day or every agreed one; a place with every worked day confirmed moves to Times confirmed.
// Own test data (example.test), removed at the end. Sends no real email.
export default () => run("crew-times", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));

  // ── Rules ───────────────────────────────────────────────────────────────
  ok(workedHours({ call: "08:00", end: "18:00", split: null }) === 10 && workedHours({ call: "22:00", end: "03:00", split: null }) === 5 && workedHours({ call: "08:00", end: "12:00", split: { call: "19:00", end: "23:00" } }) === 8, "hours: a day, overnight, a split");
  ok("error" in readWorked({ call: "8am", end: "18:00" }) && "error" in readWorked({ call: "08:00", end: "18:00", splitCall: "19:00" }) && "error" in readWorked({ call: "06:00", end: "05:00" }) && "data" in readWorked({ call: "08:00", end: "18:30" }), "times must be real, splits whole, and a day 20 hours or less");
  ok(sameTimes({ call: "08:00", end: "18:00", split: null }, { call: "08:00", end: "18:00", split: null }) && !sameTimes({ call: "08:00", end: "18:00", split: null }, { call: "08:00", end: "19:00", split: null }), "same times");
  const cell = { count: 1, call: "08:00", end: "18:00", split: null, notes: null, kit: null };
  const content = { days: [{ id: "a", date: "2099-01-01", label: "In" }, { id: "b", date: "2099-01-02", label: "" }, { id: "c", date: "2099-01-05", label: "" }], roles: [{ id: "r", role: "LX", type: "crew", kit: null }], cells: { "r:a": cell, "r:b": cell, "r:c": cell } };
  const s = pickDays(content, "r", ["a", "b", "c"], [{ date: "2099-01-01", call: "08:00", end: "19:00", splitCall: null, splitEnd: null, status: "queried", note: "ran over" }], "2099-01-03");
  ok(s.days.map(d => d.state).join() === "queried,to_check,coming" && s.days[0].changed && s.days[0].hours === 11 && s.toCheck === 1 && s.waiting === 1 && !s.allConfirmed, "each day: queried (changed), to check, still to come");

  // ── On the Hub ──────────────────────────────────────────────────────────
  const tag = crypto.randomBytes(4).toString("hex");
  const email = `crew-times-${tag}@example.test`;
  const made = { crew: [], plans: [], users: [] };
  try {
    const a = await login(admin.email), m = await login(member.email), f = await login(free.email);
    const c = await db.crew.create({ data: { name: "ZZ Times Ann", discipline: "LX", worksFor: "psg", workerType: "crew", email } });
    const bob = await db.crew.create({ data: { name: "ZZ Times Bob", discipline: "LX", worksFor: "psg", workerType: "crew" } });
    made.crew.push(c.id, bob.id);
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

    const iso = n => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    const d1 = iso(-2), d2 = iso(-1), d3 = iso(3);
    const pc = { days: [{ id: "t1", date: d1, label: "Get-in" }, { id: "t2", date: d2, label: "Show" }, { id: "t3", date: d3, label: "Out" }], roles: [{ id: "tr", role: "LX", type: "crew", kit: null }], cells: { "tr:t1": cell, "tr:t2": cell, "tr:t3": cell } };
    const plan = await db.crewPlan.create({ data: { name: "ZZ Times job", status: "confirmed", pmId: admin.id, content: JSON.stringify(pc) } });
    made.plans.push(plan.id);
    const tok = n => `zztimes${n}${Date.now()}abcdefghijklmnop`;
    const mine = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "tr", crewId: c.id, dayIds: JSON.stringify(["t1", "t2"]), status: "sheet_sent", toldAt: new Date(), token: tok(1) } });
    const bobs = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "tr", crewId: bob.id, dayIds: JSON.stringify(["t1", "t3"]), status: "confirmed", toldAt: new Date(), token: tok(2) } });

    // Crew: check your times
    ok((await a("/api/crew-app/times")).status === 403, "the crew app's times are for crew logins only");
    let x = await json(await me("/api/crew-app/times"));
    ok(x.toCheck?.length === 2 && x.toCheck.every(d => d.pickId === mine.id && d.booked?.call === "08:00"), "two worked days to check, with the booked times (not the day to come)");
    ok((await me("/api/crew-app/times", { method: "POST", body: JSON.stringify({ pickId: bobs.id, date: d1, ok: true }) })).status === 409, "not someone else's place");
    ok((await me("/api/crew-app/times", { method: "POST", body: JSON.stringify({ pickId: mine.id, date: d3, ok: true }) })).status === 409, "not a day they aren't on");
    ok((await me("/api/crew-app/times", { method: "POST", body: JSON.stringify({ pickId: mine.id, date: d2, call: "08:00", end: "20:00" }) })).status === 400, "a query needs a reason");
    await me("/api/crew-app/times", { method: "POST", body: JSON.stringify({ pickId: mine.id, date: d1, ok: true }) });
    x = await json(await me("/api/crew-app/times", { method: "POST", body: JSON.stringify({ pickId: mine.id, date: d2, call: "08:00", end: "20:00", note: "Get-out ran over" }) }));
    ok(x.toCheck?.length === 0 && x.sent?.map(d => d.state).sort().join() === "agreed,queried", "one agreed, one queried");
    ok(!!(await db.notification.findFirst({ where: { userId: admin.id, title: { contains: "ZZ Times Ann queried their times" } } })), "the PM is told about the query");

    // PM: the times table
    ok((await f(`/api/crew/plans/${plan.id}/times`)).status >= 400 && (await m(`/api/crew/plans/${plan.id}/times`, { method: "POST", body: JSON.stringify({ all: true }), headers: { "Content-Type": "application/json" } })).status >= 400, "freelancers and staff without Crew can't");
    let t = await json(await a(`/api/crew/plans/${plan.id}/times`));
    const ann = t.people?.find(p => p.pickId === mine.id), b = t.people?.find(p => p.pickId === bobs.id);
    ok(ann?.days.length === 2 && ann.days[1].changed && ann.days[1].note === "Get-out ran over" && b?.days.length === 1 && b.days[0].state === "to_check" && t.waiting === 2, "the PM sees agreed, queried (with why) and not sent yet");
    t = await json(await a(`/api/crew/plans/${plan.id}/times`, { method: "POST", body: JSON.stringify({ all: true }), headers: { "Content-Type": "application/json" } }));
    ok(t.confirmed === 1 && t.people.find(p => p.pickId === mine.id).days[0].state === "confirmed" && t.people.find(p => p.pickId === mine.id).days[1].state === "queried", "confirm all agreed: the query waits");
    ok((await db.crewPlanPick.findUnique({ where: { id: mine.id } })).status === "sheet_sent", "not Times confirmed while a day waits");
    t = await json(await a(`/api/crew/plans/${plan.id}/times`, { method: "POST", body: JSON.stringify({ pickId: mine.id, date: d2, call: "08:00", end: "19:30" }), headers: { "Content-Type": "application/json" } }));
    const row = await db.crewPickTime.findUnique({ where: { pickId_date: { pickId: mine.id, date: d2 } } });
    ok(row?.status === "confirmed" && row.end === "19:30" && row.confirmedById === admin.id, "the PM settles the queried day at 19:30");
    ok((await db.crewPlanPick.findUnique({ where: { id: mine.id } })).status === "times_confirmed", "every worked day confirmed: Times confirmed");
    ok((await me("/api/crew-app/times", { method: "POST", body: JSON.stringify({ pickId: mine.id, date: d2, ok: true }) })).status === 409, "they can't change a confirmed day");
    ok((await a(`/api/crew/plans/${plan.id}/times`, { method: "POST", body: JSON.stringify({ pickId: bobs.id, date: d3 }), headers: { "Content-Type": "application/json" } })).status === 409, "can't confirm a day still to come");
    await a(`/api/crew/plans/${plan.id}/times`, { method: "POST", body: JSON.stringify({ pickId: bobs.id, date: d1 }), headers: { "Content-Type": "application/json" } });
    ok((await db.crewPlanPick.findUnique({ where: { id: bobs.id } })).status === "confirmed", "Bob still has a day to come, so isn't Times confirmed yet");
    ok((await a(`/crew/bookings/${plan.id}`)).status === 200, "the booking page opens");
  } finally {
    await db.notification.deleteMany({ where: { title: { contains: "ZZ Times Ann" } } }).catch(() => {});
    await db.crewPlan.deleteMany({ where: { OR: [{ id: { in: made.plans } }, { name: "ZZ Times job" }] } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    await db.userInvite.deleteMany({ where: { email } }).catch(() => {});
    await db.termsAcceptance.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
