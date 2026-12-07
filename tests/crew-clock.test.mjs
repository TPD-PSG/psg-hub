import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { ukNow, round5, earliestIn, clockInCheck, workedFromClock, readWhere, clockState, mapLink } from "../lib/crewClockCore.ts";

// Replacing TeamTrack, stage 5a (7 Dec 2026): clocking in and out in the crew app. Toby: record where
// they are (refusing still clocks in, flagged); clock in from 30 minutes before the call; paid from the
// call. Clocking out fills their worked times for the PM. Own test data (example.test), removed at the
// end. Sends no real email.
export default () => run("crew-clock", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , , admin] = users;
  const json = r => r.json().catch(() => ({}));

  // ── Rules ───────────────────────────────────────────────────────────────
  ok(ukNow(new Date("2026-12-07T07:52:00Z")).time === "07:52" && ukNow(new Date("2026-07-01T23:30:00Z")).date === "2026-07-02" && ukNow(new Date("2026-07-01T23:30:00Z")).time === "00:30", "UK time: GMT in winter, BST in summer (past midnight is the next day)");
  ok(round5("07:52") === "07:50" && round5("07:53") === "07:55" && round5("23:58") === "00:00" && earliestIn("08:00") === "07:30" && earliestIn(null) === null, "times to the nearest 5 minutes; clock in from 30 minutes before the call");
  const booked = { call: "08:00", end: "18:00", split: null };
  ok("error" in clockInCheck("2099-01-02", booked, { date: "2099-01-02", time: "07:29" }) && "ok" in clockInCheck("2099-01-02", booked, { date: "2099-01-02", time: "07:30" }) && "ok" in clockInCheck("2099-01-02", booked, { date: "2099-01-02", time: "09:10" }), "not before 07:30 for an 08:00 call; late is fine");
  ok(clockInCheck("2099-01-02", booked, { date: "2099-01-01", time: "23:00" }).error?.includes("on the day") && clockInCheck("2099-01-02", booked, { date: "2099-01-03", time: "08:00" }).error?.includes("gone"), "only on the day");
  ok("ok" in clockInCheck("2099-01-02", { call: "00:15", end: "06:00", split: null }, { date: "2099-01-01", time: "23:50" }), "a call just after midnight: from 23:45 the evening before");
  ok("ok" in clockInCheck("2099-01-02", null, { date: "2099-01-02", time: "05:00" }), "no booked times: any time that day");
  let w = workedFromClock(booked, "07:41", "18:12");
  ok(w.call === "08:00" && w.end === "18:10", "early: paid from the 08:00 call; out at 18:12 is 18:10");
  w = workedFromClock(booked, "08:22", "17:58");
  ok(w.call === "08:20" && w.end === "18:00", "late in: from when they clocked in");
  ok(workedFromClock({ call: "00:15", end: "06:00", split: null }, "23:50", "06:05").call === "00:15", "early for a call after midnight: still from the call");
  ok(workedFromClock({ ...booked, split: { call: "19:00", end: "23:00" } }, "07:50", "23:00") === null && workedFromClock(booked, "07:50", null) === null, "a split, or still clocked in: nothing filled in");
  ok(workedFromClock(null, "10:01", "10:02").end === "10:05", "no booked times: in to out, at least 5 minutes");
  const loc = readWhere({ lat: "51.5072178", lng: -0.1275862, accuracy: 12.4 });
  ok(loc.lat === 51.507218 && loc.lng === -0.127586 && loc.accuracy === 12 && !loc.noLocation, "a position from the phone");
  ok(readWhere({ noLocation: true }).noLocation && readWhere({ lat: 0, lng: 0 }).noLocation && readWhere({ lat: 95, lng: 1 }).noLocation && readWhere({}).noLocation, "refused, missing or nonsense: no location");
  ok(mapLink(51.5, -0.12) === "https://www.google.com/maps/search/?api=1&query=51.5,-0.12" && mapLink(null, 1) === null, "a map link for the PM");
  const days = [{ dayId: "a", date: "2099-01-01", booked: { call: "22:00", end: "06:00", split: null } }, { dayId: "b", date: "2099-01-02", booked }];
  let st = clockState(days, [{ date: "2099-01-01", inTime: "21:45", outTime: null, inNoLocation: false, outNoLocation: false }], { date: "2099-01-02", time: "05:50" });
  ok(st.date === "2099-01-01" && st.canOut && !st.canIn, "a night shift still open from yesterday is the one to clock out of");
  st = clockState(days, [], { date: "2099-01-02", time: "07:00" });
  ok(st.date === "2099-01-02" && !st.canIn && st.wait.includes("07:30") && st.earliest === "07:30", "too early: when they can");
  ok(clockState(days, [], { date: "2099-01-05", time: "08:00" }) === null, "no day of theirs today: nothing to clock");

  // ── In the crew app ─────────────────────────────────────────────────────
  const tag = crypto.randomBytes(4).toString("hex");
  const email = `crew-clock-${tag}@example.test`;
  const made = { crew: [], plans: [], users: [] };
  try {
    const a = await login(admin.email);
    const c = await db.crew.create({ data: { name: "ZZ Clock Ann", discipline: "LX", worksFor: "psg", workerType: "crew", email } });
    const bob = await db.crew.create({ data: { name: "ZZ Clock Bob", discipline: "LX", worksFor: "psg", workerType: "crew" } });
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
    const clock = body => me("/api/crew-app/clock", { method: "POST", body: JSON.stringify(body) });

    // Today (UK) with no booked times, so the test works at any hour; and a day next week
    const today = ukNow().date;
    const later = new Date(Date.parse(`${today}T12:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
    const cell = { count: 1, call: null, end: null, split: null, notes: null, kit: null };
    const pc = { days: [{ id: "k1", date: today, label: "Show" }, { id: "k2", date: later, label: "Out" }], roles: [{ id: "kr", role: "LX", type: "crew", kit: null }], cells: { "kr:k1": cell, "kr:k2": cell } };
    const plan = await db.crewPlan.create({ data: { name: "ZZ Clock job", status: "confirmed", pmId: admin.id, content: JSON.stringify(pc) } });
    made.plans.push(plan.id);
    const tok = n => `zzclock${n}${Date.now()}abcdefghijklmnop`;
    const mine = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "kr", crewId: c.id, dayIds: JSON.stringify(["k1"]), status: "sheet_sent", toldAt: new Date(), token: tok(1) } });
    const nextWeek = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "kr", crewId: c.id, dayIds: JSON.stringify(["k2"]), status: "confirmed", toldAt: new Date(), token: tok(2) } });
    const bobs = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "kr", crewId: bob.id, dayIds: JSON.stringify(["k1"]), status: "confirmed", toldAt: new Date(), token: tok(3) } });

    ok((await a("/api/crew-app/clock", { method: "POST", body: JSON.stringify({ pickId: mine.id, action: "in" }), headers: { "Content-Type": "application/json" } })).status === 403, "clocking is for crew logins");
    let job = await json(await me(`/api/crew-app/shifts/${mine.id}`));
    ok(job.clock?.date === today && job.clock.canIn && !job.clock.canOut, "the job page offers Clock in today");
    ok((await json(await me(`/api/crew-app/shifts/${nextWeek.id}`))).clock === null, "…not on a job with no day today");
    ok((await clock({ pickId: bobs.id, action: "in" })).status === 404 && (await clock({ pickId: nextWeek.id, action: "in" })).status === 400 && (await clock({ pickId: mine.id, action: "out" })).status === 400 && (await clock({ pickId: mine.id, action: "dance" })).status === 400, "not someone else's shift, not a day they aren't on, not out before in");
    r = await clock({ pickId: mine.id, action: "in", lat: 53.4808, lng: -2.2426, accuracy: 20 });
    let x = await json(r);
    ok(r.status === 200 && x.clock.inTime && x.clock.canOut && !x.clock.canIn, "clocked in, with where they were");
    ok((await clock({ pickId: mine.id, action: "in" })).status === 400, "only once a day");
    const row = await db.crewClock.findUnique({ where: { pickId_date: { pickId: mine.id, date: today } } });
    ok(row?.inLat === 53.4808 && !row.inNoLocation && row.inTime === x.clock.inTime, "kept: UK time and position");
    x = await json(await clock({ pickId: mine.id, action: "out", noLocation: true }));
    ok(x.clock?.outTime && !x.clock.canOut && x.clock.noLocation, "clocked out without sharing location (still allowed, flagged)");
    const t = await db.crewPickTime.findUnique({ where: { pickId_date: { pickId: mine.id, date: today } } });
    ok(t?.status === "agreed" && t.call === round5(row.inTime), "clocking out filled their worked times, agreed, for the PM");

    // The PM sees the clock on Worked times
    const pm = await json(await a(`/api/crew/plans/${plan.id}/times`));
    const ann = pm.people?.find(p => p.pickId === mine.id)?.days.find(d => d.date === today);
    ok(ann?.clock?.inTime === row.inTime && ann.clock.inMap?.includes("53.4808,-2.2426") && ann.clock.outMap === null && ann.clock.noLocation, "the PM sees the clock times, where they clocked in, and that location wasn't shared at the end");
    await a(`/api/crew/plans/${plan.id}/times`, { method: "POST", body: JSON.stringify({ pickId: mine.id, date: today, call: "09:00", end: "17:00" }), headers: { "Content-Type": "application/json" } });
    ok((await db.crewPickTime.findUnique({ where: { pickId_date: { pickId: mine.id, date: today } } }))?.status === "confirmed", "the PM confirms the day as usual");
  } finally {
    await db.crewPlan.deleteMany({ where: { OR: [{ id: { in: made.plans } }, { name: "ZZ Clock job" }] } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    await db.userInvite.deleteMany({ where: { email } }).catch(() => {});
    await db.termsAcceptance.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
