import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { readRating, averageOf, ratingBadge, ratingLabel, RATING_LEVELS } from "../lib/crewRatingCore.ts";

// Replacing TeamTrack, stage 5d (7 Dec 2026): rating crew. Toby: the PM and the crew chief rate, 5
// levels; only directors and PMs with the Crew permission see ratings; crew chiefs can't (only their
// own). Own test data (example.test), removed at the end. Sends no real email.
export default () => run("crew-ratings", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));

  // ── Rules ───────────────────────────────────────────────────────────────
  ok(RATING_LEVELS.length === 5 && ratingLabel(5) === "Excellent" && ratingLabel(1) === "Poor" && ratingLabel(9) === "", "five levels, Poor to Excellent");
  ok(readRating({ score: 4, note: "  Quick   and tidy " }).note === "Quick and tidy" && readRating({ score: "3" }).score === 3 && readRating({ score: 3, note: " " }).note === null, "a rating and an optional note");
  ok("error" in readRating({ score: 0 }) && "error" in readRating({ score: 6 }) && "error" in readRating({ score: 2.5 }) && "error" in readRating(null), "only whole scores 1 to 5");
  ok(averageOf([5, 4, 4]) === 4.3 && averageOf([]) === null && ratingBadge(4.25, 4) === "★ 4.3 (4)" && ratingBadge(null, 0) === "", "the average, to one place");

  // ── On the Hub and in the crew app ──────────────────────────────────────
  const tag = crypto.randomBytes(4).toString("hex");
  const email = `crew-rate-${tag}@example.test`;
  const made = { crew: [], plans: [], users: [] };
  try {
    const a = await login(admin.email), m = await login(member.email);
    const post = (who, url, body) => who(url, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });
    const mk = data => db.crew.create({ data: { worksFor: "psg", discipline: "LX", ...data } }).then(c => (made.crew.push(c.id), c));
    const chief = await mk({ name: "ZZ Rate Chief", workerType: "crew", email });
    const ann = await mk({ name: "ZZ Rate Ann", workerType: "crew" });
    const bob = await mk({ name: "ZZ Rate Bob", workerType: "freelancer" });
    const cat = await mk({ name: "ZZ Rate Cat", workerType: "freelancer" });

    const cell = { count: 2, call: "08:00", end: "18:00", split: null, notes: null, kit: null };
    const pc = { days: [{ id: "q1", date: "2099-07-01", label: "In" }], roles: [{ id: "qc", role: "Crew Chief", type: "crew", kit: null }, { id: "qr", role: "LX", type: "crew", kit: "Torch" }], cells: { "qc:q1": cell, "qr:q1": cell } };
    const plan = await db.crewPlan.create({ data: { name: "ZZ Rate job", status: "confirmed", pmId: admin.id, content: JSON.stringify(pc) } });
    made.plans.push(plan.id);
    const tok = n => `zzrate${n}${Date.now()}abcdefghijklmnop`;
    const pk = (crewId, roleId, status, n) => db.crewPlanPick.create({ data: { planId: plan.id, roleId, crewId, dayIds: JSON.stringify(["q1"]), status, toldAt: new Date(), token: tok(n) } });
    const chiefPick = await pk(chief.id, "qc", "sheet_sent", 1);
    const annPick = await pk(ann.id, "qr", "sheet_sent", 2);
    const bobPick = await pk(bob.id, "qr", "confirmed", 3);
    const catPick = await pk(cat.id, "qr", "declined", 4);
    const R = `/api/crew/plans/${plan.id}/ratings`;

    // The PM rates
    ok((await m(R)).status === 403 && (await post(m, R, { pickId: annPick.id, score: 5 })).status === 403, "no Crew permission: no ratings");
    let d = await json(await a(R));
    ok(d.people?.length === 3 && !d.people.some(p => p.pickId === catPick.id), "everyone booked and sent can be rated (not someone who said no)");
    ok((await post(a, R, { pickId: annPick.id, score: 7 })).status === 400 && (await post(a, R, { pickId: catPick.id, score: 3 })).status === 400, "a score 1 to 5, for someone on the job");
    d = await json(await post(a, R, { pickId: annPick.id, score: 4, note: "Quick on the focus" }));
    let annR = d.people?.find(p => p.pickId === annPick.id)?.ratings;
    ok(annR?.length === 1 && annR[0].score === 4 && annR[0].label === "Very good" && annR[0].note === "Quick on the focus" && !annR[0].byChief, "the PM rates Ann");
    d = await json(await post(a, R, { pickId: annPick.id, score: 5 }));
    annR = d.people.find(p => p.pickId === annPick.id).ratings;
    ok(annR.length === 1 && annR[0].score === 5 && annR[0].note === null, "rating again changes it");

    // The crew chief, in the crew app
    const inv = await json(await a(`/api/crew/${chief.id}/app-invite`, { method: "POST" }));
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
    const C = `/api/crew-app/shifts/${chiefPick.id}/ratings`;

    const hub = (await me(R)).status;
    ok(hub !== 200 && hub !== 201, "the chief can't open the Hub's ratings");
    d = await json(await me(C));
    ok(d.people?.length === 2 && d.people.every(p => p.mine === null) && !d.people.some(p => p.name === "ZZ Rate Chief"), "the chief sees their crew (not themselves), and no one else's ratings");
    r = await me(C, { method: "POST", body: JSON.stringify({ pickId: bobPick.id, score: 3, note: "Late back from lunch" }) });
    d = await json(r);
    ok(r.status === 200 && d.people.find(p => p.pickId === bobPick.id)?.mine?.score === 3 && d.people.find(p => p.pickId === annPick.id)?.mine === null, "the chief rates Bob, and still can't see the PM's rating of Ann");
    ok((await me(C, { method: "POST", body: JSON.stringify({ pickId: chiefPick.id, score: 5 }) })).status === 400, "not themselves");
    // Someone else's place isn't the chief's: no rating from there
    ok((await me(`/api/crew-app/shifts/${annPick.id}/ratings`)).status === 403, "only from the chief's own place");
    d = await json(await a(R));
    const bobR = d.people.find(p => p.pickId === bobPick.id).ratings;
    ok(bobR.length === 1 && bobR[0].byChief && bobR[0].by === "ZZ Rate Chief (crew chief)", "the PM sees the chief's rating, marked");

    // The profile and the picker
    ok((await m(`/api/crew/${ann.id}/ratings`)).status === 403, "profiles: Crew permission only");
    d = await json(await a(`/api/crew/${ann.id}/ratings`));
    ok(d.avg === 5 && d.count === 1 && d.list[0].job === "ZZ Rate job" && d.list[0].label === "Excellent", "Ann's profile shows her rating and the job");
    d = await json(await a(`/api/crew/plans/${plan.id}/candidates?roleId=qr`));
    const c = n => d.people?.find(x => x.name === n);
    ok(c("ZZ Rate Ann")?.rating?.avg === 5 && c("ZZ Rate Bob")?.rating?.count === 1 && !c("ZZ Rate Cat")?.rating, "the picker shows each person's average");

    // Kit for the role on the crew app's job page
    const withKit = { ...pc, roles: pc.roles.map(r => (r.id === "qc" ? { ...r, kit: "Radio and torch" } : r)), cells: { ...pc.cells, "qc:q1": { ...cell, kit: "Hi-vis for the dock" } } };
    await db.crewPlan.update({ where: { id: plan.id }, data: { content: JSON.stringify(withKit) } });
    const job = await json(await me(`/api/crew-app/shifts/${chiefPick.id}`));
    ok(job.job?.kit?.all === "Radio and torch" && job.job.kit.days.length === 1 && job.job.kit.days[0].endsWith(": Hi-vis for the dock"), "the job page lists the kit to bring: for the role, and extra on one day");
  } finally {
    await db.crewPlan.deleteMany({ where: { OR: [{ id: { in: made.plans } }, { name: "ZZ Rate job" }] } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    await db.userInvite.deleteMany({ where: { email } }).catch(() => {});
    await db.termsAcceptance.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
