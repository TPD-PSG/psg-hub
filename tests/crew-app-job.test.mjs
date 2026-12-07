import crypto from "crypto";
import { run, BASE } from "./lib.mjs";

// Replacing TeamTrack, stage 3b (7 Dec 2026): the job page in the crew app. One of their own shifts:
// days and calls, where, the crew chief and PM with phone numbers, hotel, who else is on (names and
// roles only), wear, notes, the info pack once booked; "I can't make it any more" after accepting.
// Own test data (example.test), removed at the end. Sends no real email.
export default () => run("crew-app-job", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const admin = users[3];
  const json = r => r.json().catch(() => ({}));
  const tag = crypto.randomBytes(4).toString("hex");
  const email = `crew-job-${tag}@example.test`;
  const made = { crew: [], plans: [], users: [] };
  try {
    const a = await login(admin.email);
    const c = await db.crew.create({ data: { name: "ZZ Job Ann", discipline: "LX", worksFor: "psg", workerType: "freelancer", email, phone: "07700 900001" } });
    const chief = await db.crew.create({ data: { name: "ZZ Job Chief", discipline: "LX", worksFor: "psg", workerType: "crew", phone: "07700 900002", email: "crew-job-chief@example.test" } });
    const mate = await db.crew.create({ data: { name: "ZZ Job Mate", discipline: "LX", worksFor: "psg", workerType: "crew", phone: "07700 900003" } });
    const pencilled = await db.crew.create({ data: { name: "ZZ Job Pencil", discipline: "LX", worksFor: "psg", workerType: "crew" } });
    made.crew.push(c.id, chief.id, mate.id, pencilled.id);

    // Their crew app login (through the invite, as in 3a)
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

    // A booking: them on LX, a crew chief, a mate, someone only pencilled
    const iso = n => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    const cell = { count: 2, call: "08:00", end: "18:00", split: null, notes: null, kit: null };
    const content = { days: [{ id: "j1", date: iso(4), label: "Get-in" }, { id: "j2", date: iso(5), label: "Show" }], roles: [{ id: "jc", role: "Crew Chief", type: "crew", kit: null }, { id: "jr", role: "LX", type: "freelancer", kit: null }], cells: { "jc:j1": { ...cell, count: 1 }, "jr:j1": cell, "jr:j2": cell } };
    const plan = await db.crewPlan.create({ data: { name: "ZZ Job booking", status: "confirmed", venueText: "Stage door, 1 Test Street", wear: "Blacks", notes: "Park round the back", content: JSON.stringify(content) } });
    const other = await db.crewPlan.create({ data: { name: "ZZ Job other", status: "confirmed", content: JSON.stringify(content) } });
    made.plans.push(plan.id, other.id);
    const tok = n => `zzjob${n}${Date.now()}abcdefghijklmnop`;
    const mine = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "jr", crewId: c.id, dayIds: JSON.stringify(["j1", "j2"]), status: "confirmed", hotel: "booked", hotelNote: "Premier Inn, 2 nights", toldAt: new Date(), token: tok(1) } });
    await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "jc", crewId: chief.id, dayIds: JSON.stringify(["j1"]), status: "confirmed", toldAt: new Date(), token: tok(2) } });
    await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "jr", crewId: mate.id, dayIds: JSON.stringify(["j1"]), status: "sheet_sent", toldAt: new Date(), token: tok(3) } });
    await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "jr", crewId: pencilled.id, dayIds: JSON.stringify(["j2"]), status: "pencil", toldAt: new Date(), token: tok(4) } });
    const notMine = await db.crewPlanPick.create({ data: { planId: other.id, roleId: "jr", crewId: mate.id, dayIds: JSON.stringify(["j1"]), status: "confirmed", toldAt: new Date(), token: tok(5) } });

    // The job page
    ok((await a(`/api/crew-app/shifts/${mine.id}`)).status === 403, "the job page is for crew logins only");
    ok((await me(`/api/crew-app/shifts/${notMine.id}`)).status === 404 && (await me("/api/crew-app/shifts/abc")).status === 404, "someone else's shift isn't there");
    let d = await json(await me(`/api/crew-app/shifts/${mine.id}`));
    ok(d.job?.role === "LX" && d.job.name === "ZZ Job booking" && d.job.days.length === 2 && d.job.where === "Stage door, 1 Test Street", "their role, days and where");
    ok(d.job?.chief?.name === "ZZ Job Chief" && d.job.chief.phone === "07700 900002" && !d.job.youAreChief, "the crew chief to report to, with their number");
    ok(d.job?.hotel === "Hotel booked by us" && d.job.hotelNote === "Premier Inn, 2 nights" && d.job.wear === "Blacks" && d.job.notes === "Park round the back", "hotel, what to wear and notes");
    ok(d.job?.others.map(o => o.name).join() === "ZZ Job Chief,ZZ Job Mate", "who else is on: booked people only (not someone pencilled)");
    const text = JSON.stringify(d);
    ok(!text.includes("07700 900003") && !text.includes("crew-job-chief@") && !/rate|cost|quoted/i.test(text), "no other phone numbers, emails, rates or costs");
    ok(d.canAnswer && !d.canWithdraw && d.hasPack, "booked: accept, and the info pack");
    ok((await me(`/crew-app/shift/${mine.id}`)).status === 200, "the job page opens in the crew app");

    // Accept, then can't make it any more
    await me(`/api/crew-booking/${mine.token}`, { method: "POST", body: JSON.stringify({ answer: "accepted" }) });
    d = await json(await me(`/api/crew-app/shifts/${mine.id}`));
    ok(!d.canAnswer && d.canWithdraw, "accepted: they can still say they can't make it");
    const w = await me(`/api/crew-booking/${mine.token}`, { method: "POST", body: JSON.stringify({ answer: "declined", note: "Off sick" }) });
    const row = await db.crewPlanPick.findUnique({ where: { id: mine.id } });
    const msg = await db.crewPlanMessage.findFirst({ where: { pickId: mine.id, kind: "declined" } });
    ok(w.status === 200 && row.status === "declined" && row.reply === "Off sick" && msg?.subject.includes("the place is open again"), "can't make it any more: the place opens and the PM is told");
    d = await json(await me(`/api/crew-app/shifts/${mine.id}`));
    ok(!d.canAnswer && !d.canWithdraw && !d.hasPack, "then nothing more to answer, and no info pack");
  } finally {
    await db.crewPlan.deleteMany({ where: { OR: [{ id: { in: made.plans } }, { name: { startsWith: "ZZ Job " } }] } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    await db.userInvite.deleteMany({ where: { email } }).catch(() => {});
    await db.termsAcceptance.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
