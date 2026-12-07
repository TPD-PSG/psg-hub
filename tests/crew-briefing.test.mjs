import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { cleanBriefing, briefingFor, readSignOff, BRIEFING_MAX } from "../lib/crewBriefingCore.ts";
import { ukNow } from "../lib/crewClockCore.ts";

// Replacing TeamTrack, stage 5c (7 Dec 2026): the briefing signed before clocking in. Toby: a standard
// briefing plus the booking's extras; signed every day; Clock in shows it and signing clocks them in.
// Own test data (example.test), removed at the end; the standard briefing setting is put back.
export default () => run("crew-briefing", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));

  // ── Rules ───────────────────────────────────────────────────────────────
  ok(cleanBriefing("  Hard hats\r\n\r\n\r\n\r\nSteel toes  ") === "Hard hats\n\nSteel toes" && cleanBriefing(5) === "" && cleanBriefing("x".repeat(5000)).length === BRIEFING_MAX, "a briefing is tidied");
  ok(briefingFor("Standard", "Dock door") === "Standard\n\nFor this job:\nDock door" && briefingFor("Standard", " ") === "Standard" && briefingFor(null, "Dock door") === "Dock door" && briefingFor("", null) === "", "the standard briefing, then the job's extras; nothing when neither is written");
  ok(readSignOff({ agree: true, name: "  Ann   Lee " }).name === "Ann Lee", "signed: ticked and named");
  ok("error" in readSignOff({ agree: false, name: "Ann" }) && "error" in readSignOff({ agree: true, name: "A" }) && "error" in readSignOff({ agree: "yes", name: "Ann" }) && "error" in readSignOff(null), "not ticked, or no name: not signed");

  // ── On the Hub and in the crew app ──────────────────────────────────────
  const tag = crypto.randomBytes(4).toString("hex");
  const email = `crew-brief-${tag}@example.test`;
  const made = { crew: [], plans: [], users: [] };
  const before = await db.setting.findUnique({ where: { key: "crewBriefing" } });
  try {
    const a = await login(admin.email), m = await login(member.email);
    const put = (who, url, body) => who(url, { method: "PUT", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });

    // The standard briefing on Rates and IR35
    ok((await put(m, "/api/crew-pay-rates", { briefing: "x" })).status === 403, "only people who can change rates set the briefing");
    ok((await put(a, "/api/crew-pay-rates", { briefing: 5 })).status === 400, "the briefing is text");
    let r = await put(a, "/api/crew-pay-rates", { briefing: "  Sign in with the crew chief.\nHard hats on stage.  " });
    ok(r.status === 200 && (await json(r)).briefing === "Sign in with the crew chief.\nHard hats on stage.", "the standard briefing is saved");
    ok((await json(await a("/api/crew-pay-rates?all=1"))).briefing === "Sign in with the crew chief.\nHard hats on stage.", "…and shown on the Rates page");

    // A crew login booked today with the booking's extras
    const c = await db.crew.create({ data: { name: "ZZ Brief Ann", discipline: "LX", worksFor: "psg", workerType: "crew", email } });
    made.crew.push(c.id);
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
    r = await fetch(`${BASE}/api/auth/csrf`); keep(r);
    const { csrfToken } = await r.json();
    r = await fetch(`${BASE}/api/auth/callback/credentials`, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded", cookie: cookie() }, body: new URLSearchParams({ csrfToken, email, password: pw, callbackUrl: BASE }) });
    keep(r);
    const me = (path, init = {}) => fetch(BASE + path, { ...init, redirect: "manual", headers: { ...(init.headers || {}), cookie: cookie(), "Content-Type": "application/json" } });
    const clock = body => me("/api/crew-app/clock", { method: "POST", body: JSON.stringify(body) });

    const today = ukNow().date;
    const cell = { count: 1, call: null, end: null, split: null, notes: null, kit: null };
    const pc = { days: [{ id: "b1", date: today, label: "Show" }], roles: [{ id: "br", role: "LX", type: "crew", kit: null }], cells: { "br:b1": cell } };
    const plan = await db.crewPlan.create({ data: { name: "ZZ Brief job", status: "confirmed", pmId: admin.id, content: JSON.stringify(pc) } });
    made.plans.push(plan.id);
    r = await put(a, `/api/crew/plans/${plan.id}`, { briefing: "  Use the dock door.  " });
    ok(r.status === 200 && (await db.crewPlan.findUnique({ where: { id: plan.id } }))?.briefing === "Use the dock door.", "the PM adds this job's extras on the booking");
    const pg = await json(await a(`/api/crew/plans/${plan.id}`));
    ok(pg.plan?.briefing === "Use the dock door." && pg.standardBriefing?.startsWith("Sign in with the crew chief"), "the booking page shows both");
    const mine = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "br", crewId: c.id, dayIds: JSON.stringify(["b1"]), status: "confirmed", toldAt: new Date(), token: `zzbrief${Date.now()}abcdefghijklmnop` } });

    const job = await json(await me(`/api/crew-app/shifts/${mine.id}`));
    const words = "Sign in with the crew chief.\nHard hats on stage.\n\nFor this job:\nUse the dock door.";
    ok(job.clock?.canIn && job.clock.briefing === words, "the job page has today's briefing to sign");
    r = await clock({ pickId: mine.id, action: "in", noLocation: true });
    let x = await json(r);
    ok(r.status === 400 && x.error.includes("Tick") && x.briefing === words, "no clocking in without signing (the briefing comes back to show)");
    ok((await clock({ pickId: mine.id, action: "in", noLocation: true, signOff: { agree: true, name: "" } })).status === 400, "…nor without a name");
    ok((await db.crewClock.count({ where: { pickId: mine.id } })) === 0, "not clocked in yet");
    r = await clock({ pickId: mine.id, action: "in", noLocation: true, signOff: { agree: true, name: "Ann Lee" } });
    x = await json(r);
    ok(r.status === 200 && x.clock.inTime && x.clock.briefing === null, "signing clocks them in");
    const row = await db.crewClock.findUnique({ where: { pickId_date: { pickId: mine.id, date: today } } });
    ok(row?.briefingName === "Ann Lee" && row.briefingText === words && row.briefingAt, "kept: the words they signed, their name and when");

    // The PM sees it on Worked times
    const pm = await json(await a(`/api/crew/plans/${plan.id}/times`));
    const day = pm.people?.find(p => p.pickId === mine.id)?.days.find(d => d.date === today);
    ok(day?.clock?.briefing?.name === "Ann Lee" && day.clock.briefing.text === words, "the PM sees who signed and what");

    // No briefing at all: clocking in as before
    await put(a, "/api/crew-pay-rates", { briefing: "" });
    await put(a, `/api/crew/plans/${plan.id}`, { briefing: "" });
    await db.crewClock.deleteMany({ where: { pickId: mine.id } });
    ok((await json(await me(`/api/crew-app/shifts/${mine.id}`))).clock?.briefing === null, "no briefing written: nothing to sign");
    r = await clock({ pickId: mine.id, action: "in", noLocation: true });
    ok(r.status === 200 && (await db.crewClock.findFirst({ where: { pickId: mine.id } }))?.briefingName === null, "…and they clock in as before");
  } finally {
    if (before) await db.setting.upsert({ where: { key: "crewBriefing" }, update: { value: before.value }, create: { key: "crewBriefing", value: before.value } }).catch(() => {});
    else await db.setting.deleteMany({ where: { key: "crewBriefing" } }).catch(() => {});
    await db.crewPlan.deleteMany({ where: { OR: [{ id: { in: made.plans } }, { name: "ZZ Brief job" }] } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    await db.userInvite.deleteMany({ where: { email } }).catch(() => {});
    await db.termsAcceptance.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
