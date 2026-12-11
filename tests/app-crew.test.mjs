import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { readPressedAt, ukNow } from "../lib/crewClockCore.ts";

// PSG Hub phone app, stage 3 (9 Dec 2026): crew and freelancers. Clocking in or out pressed with no
// signal keeps the time it was pressed (up to 12 hours back) and the PM sees it was sent later; the
// app's "Are you free?" list; "Your stay" with who booked it and who else from the crew is there (no
// rates). Own test data (example.test), removed at the end. Sends no email.
export default () => run("app-crew", async ({ db, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const IP = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`; // its own address for the phone sign-in limit (30 per 15 minutes): CI runs the whole suite from one
  const json = r => r.json().catch(() => ({}));
  const sha = s => crypto.createHash("sha256").update(s).digest("hex");

  // ── Rules ───────────────────────────────────────────────────────────────
  const now = new Date("2099-03-04T10:00:00Z");
  ok(readPressedAt(undefined, now).at === now && !readPressedAt(null, now).sentLater, "nothing given: now, sent straight away");
  ok(!readPressedAt(new Date(now - 90_000).toISOString(), now).sentLater, "within 2 minutes: counts as now");
  const late = readPressedAt(new Date(now - 40 * 60_000).toISOString(), now);
  ok(late.sentLater && late.at.getTime() === now - 40 * 60_000, "40 minutes ago: that time, flagged as sent later");
  ok("error" in readPressedAt(new Date(now - 13 * 3600_000).toISOString(), now) && "error" in readPressedAt(new Date(+now + 10 * 60_000).toISOString(), now) && "error" in readPressedAt("soon", now), "over 12 hours back, in the future, or nonsense: refused");

  const tag = crypto.randomBytes(4).toString("hex");
  const email = `app-crew-${tag}@example.test`;
  const made = { crew: [], plans: [], users: [] };
  try {
    const u = await db.user.create({ data: { email, name: "ZZ App Crew Ann", role: "crew", passwordHash: "x", permissions: JSON.stringify({ modules: [], allProductions: false, entityIds: [] }) } });
    made.users.push(u.id);
    const ann = await db.crew.create({ data: { name: "ZZ App Crew Ann", email, discipline: "LX", worksFor: "psg", workerType: "crew", userId: u.id } });
    const bob = await db.crew.create({ data: { name: "ZZ App Crew Bob", discipline: "LX", worksFor: "psg", workerType: "crew" } });
    const cat = await db.crew.create({ data: { name: "ZZ App Crew Cat", discipline: "LX", worksFor: "psg", workerType: "crew" } });
    made.crew.push(ann.id, bob.id, cat.id);

    // Signed in on the phone
    await db.appSignInCode.create({ data: { email, codeHash: sha(`${email}:246810`), expiresAt: new Date(Date.now() + 600_000) } });
    const v = await json(await fetch(`${BASE}/api/app/v1/auth/verify`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": IP }, body: JSON.stringify({ email, code: "246810", app: "psg", deviceName: "Test phone", platform: "ios" }) }));
    const token = v.token;
    ok(/^hubapp_/.test(token ?? ""), "a crew login signs a phone in");
    const call = (path, body, method) => fetch(BASE + path, { method: method ?? (body ? "POST" : "GET"), redirect: "manual", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });

    const today = ukNow().date;
    const later = new Date(Date.parse(`${today}T12:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
    const cell = { count: 2, call: null, end: null, split: null, notes: null, kit: null };
    const pc = { days: [{ id: "a1", date: today, label: "Show" }, { id: "a2", date: later, label: "Out" }], roles: [{ id: "ar", role: "LX", type: "crew", kit: null }], cells: { "ar:a1": cell, "ar:a2": cell } };
    const plan = await db.crewPlan.create({ data: { name: `ZZ App crew job ${tag}`, status: "confirmed", content: JSON.stringify(pc) } });
    const gone = await db.crewPlan.create({ data: { name: `ZZ App crew cancelled ${tag}`, status: "cancelled", content: JSON.stringify(pc) } });
    made.plans.push(plan.id, gone.id);
    const tok = n => `zzappcrew${n}${tag}abcdefghijklmnop`;
    const mine = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "ar", crewId: ann.id, dayIds: JSON.stringify(["a1", "a2"]), status: "sheet_sent", toldAt: new Date(), token: tok(1) } });
    const bobs = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "ar", crewId: bob.id, dayIds: JSON.stringify(["a1"]), status: "confirmed", toldAt: new Date(), token: tok(2) } });
    const cats = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "ar", crewId: cat.id, dayIds: JSON.stringify(["a2"]), status: "confirmed", toldAt: new Date(), token: tok(3) } });

    // ── Clock in with no signal: the time pressed is kept ─────────────────
    const pressed = new Date(Date.now() - 5 * 60_000);
    let r = await call("/api/crew-app/clock", { pickId: mine.id, action: "in", pressedAt: pressed.toISOString(), noLocation: true });
    let d = await json(r);
    let row = await db.crewClock.findFirst({ where: { pickId: mine.id } });
    ok(r.status === 200 && d.clock?.inTime === ukNow(pressed).time && !!row?.inSentAt && Math.abs(row.inAt - pressed) < 1000, "clocked in 5 minutes ago with no signal: that time, and when it arrived");
    ok((await call("/api/crew-app/clock", { pickId: mine.id, action: "out", pressedAt: new Date(Date.now() - 13 * 3600_000).toISOString() })).status === 400, "a press over 12 hours old is refused");

    // Clocking out sent through the app's safe-resend queue, then the same again (a retry)
    const out = { key: `zzclockout${tag}`, method: "POST", path: "/api/crew-app/clock", json: { pickId: mine.id, action: "out", pressedAt: new Date(Date.now() - 3 * 60_000).toISOString(), noLocation: true } };
    d = await json(await call("/api/app/v1/sync", out));
    row = await db.crewClock.findFirst({ where: { pickId: mine.id } });
    ok(d.status === 200 && !d.replayed && !!row?.outSentAt && !!row.outTime, "clock out sent later through the queue");
    d = await json(await call("/api/app/v1/sync", out));
    ok(d.replayed && d.status === 200, "…sent again, it isn't done twice");

    // ── "Are you free?" ───────────────────────────────────────────────────
    await db.crewAvailAsk.create({ data: { planId: plan.id, roleId: "ar", crewId: ann.id, dayIds: JSON.stringify(["a2"]), token: tok(4) } });
    await db.crewAvailAsk.create({ data: { planId: gone.id, roleId: "ar", crewId: ann.id, dayIds: JSON.stringify(["a2"]), token: tok(5) } });
    await db.crewAvailAsk.create({ data: { planId: plan.id, roleId: "ar", crewId: bob.id, dayIds: JSON.stringify(["a2"]), token: tok(6) } });
    d = await json(await call("/api/crew-app/availability"));
    ok(d.asks?.length === 1 && d.asks[0].token === tok(4) && d.asks[0].role === "LX" && d.asks[0].first === later && !d.asks[0].answered, "Are you free: only their own, on a live booking");
    r = await call(`/api/crew-availability/${tok(4)}`, { freeDayIds: ["a2"], note: "" });
    ok(r.status === 200 && (await json(await call("/api/crew-app/availability"))).asks[0].answered, "answered from the app through their link: shown as answered");

    // ── Your stay ─────────────────────────────────────────────────────────
    const night = (n) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000);
    const acc = await db.crewAccommodation.create({ data: { planId: plan.id, hotelName: "ZZ Test Hotel", breakfast: true, vanParking: true, notes: "Car park round the back", paidBy: "client" } });
    await db.crewStay.create({ data: { accommodationId: acc.id, pickId: mine.id, checkIn: night(0), checkOut: night(2), bookingRef: "ZZREF1", ratePerNight: 89 } });
    await db.crewStay.create({ data: { accommodationId: acc.id, pickId: bobs.id, checkIn: night(1), checkOut: night(2), bookingRef: "ZZREF2", ratePerNight: 89 } });
    await db.crewStay.create({ data: { accommodationId: acc.id, pickId: cats.id, checkIn: night(5), checkOut: night(7), ratePerNight: 89 } });
    d = await json(await call("/api/crew-app/stays"));
    const st = d.stays?.[0];
    ok(d.stays?.length === 1 && st.hotel === "ZZ Test Hotel" && st.nights === 2 && st.ref === "ZZREF1" && st.breakfast && st.vanParking && st.notes === "Car park round the back" && st.pickId === mine.id, "Your stay: their own hotel, nights, ref, breakfast, van parking, notes");
    ok(st?.bookedBy === "The client" && st.others.length === 1 && st.others[0].name === "ZZ App Crew Bob" && st.others[0].role === "LX", "…booked by the client; Bob is there too (Cat's nights don't overlap)");
    // The rate (89) mustn't appear as a value anywhere; ids and dates can contain "89" by chance
    ok(!/:89(\.0+)?[,}\]]/.test(JSON.stringify(d)) && !("ratePerNight" in (st ?? {})), "…and no rates");
    await db.crewPlanPick.update({ where: { id: bobs.id }, data: { status: "released" } });
    ok((await json(await call("/api/crew-app/stays"))).stays[0].others.length === 0, "someone let go isn't shown as staying");

    // Not for staff logins or no token
    ok((await fetch(`${BASE}/api/crew-app/stays`, { redirect: "manual" })).status !== 200 && (await fetch(`${BASE}/api/crew-app/availability`, { redirect: "manual" })).status !== 200, "the new routes need a crew login");
  } finally {
    await db.crewPlan.deleteMany({ where: { id: { in: made.plans } } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    await db.appSignInCode.deleteMany({ where: { email } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
