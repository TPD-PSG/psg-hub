import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { crewMayOpen } from "../lib/crewAppCore.ts";
import { canAccess, parsePerms, CREW_PERMS } from "../lib/permissions.ts";

// Replacing TeamTrack, stage 3a (7 Dec 2026): crew app logins. Invited from a crew profile, linked to
// their crew directory record on accepting, and shut out of the rest of the Hub (pages go to the crew
// app, APIs refused). The app's Shifts: their bookings still to come, with Accept / Can't do it.
// Own test data (example.test), removed at the end. Sends no real email.
export default () => run("crew-app", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));

  // ── Rules ───────────────────────────────────────────────────────────────
  ok(crewMayOpen("/crew-app") && crewMayOpen("/crew-app/me") && crewMayOpen("/api/crew-app/shifts") && crewMayOpen("/api/notifications"), "the crew app and notifications are open to crew");
  ok(crewMayOpen("/psg-logo.png") && crewMayOpen("/manifest.json") && crewMayOpen("/fonts/x.woff2"), "the Hub's own files are open");
  ok(!crewMayOpen("/") && !crewMayOpen("/productions") && !crewMayOpen("/api/productions") && !crewMayOpen("/crew/5.json") && !crewMayOpen("/api/x.json") && !crewMayOpen("/crew-apps") && !crewMayOpen("/finance"), "everything else is shut");
  ok(!canAccess(parsePerms(null), "productions", "crew") && !canAccess(parsePerms(CREW_PERMS), "crew", "crew"), "crew logins get no Hub module, even with no permissions saved");

  // ── On the Hub ──────────────────────────────────────────────────────────
  const tag = crypto.randomBytes(4).toString("hex");
  const email = `crew-app-${tag}@example.test`;
  const catEmail = `crew-app-cat-${tag}@example.test`;
  const made = { crew: [], plans: [], users: [] };
  try {
    const a = await login(admin.email), m = await login(member.email), f = await login(free.email);
    const c = await db.crew.create({ data: { name: "ZZ App Ann", discipline: "LX", worksFor: "psg", workerType: "freelancer", email } });
    const noEmail = await db.crew.create({ data: { name: "ZZ App Bob", discipline: "LX", worksFor: "psg", workerType: "crew" } });
    made.crew.push(c.id, noEmail.id);

    ok((await f(`/api/crew/${c.id}/app-invite`, { method: "POST" })).status === 403, "freelancers can't invite");
    ok((await m(`/api/crew/${c.id}/app-invite`, { method: "POST" })).status === 403, "staff without Crew can't invite");
    ok((await a(`/api/crew/${noEmail.id}/app-invite`, { method: "POST" })).status === 400, "no email, no invite");
    const staffClash = await db.crew.create({ data: { name: "ZZ App Staff", discipline: "LX", worksFor: "psg", email: admin.email } });
    made.crew.push(staffClash.id);
    ok((await a(`/api/crew/${staffClash.id}/app-invite`, { method: "POST" })).status === 409, "an email that's already a staff login is refused");

    // Several at once from the crew directory list (11 Dec 2026)
    const cat = await db.crew.create({ data: { name: "ZZ App Cat", discipline: "LX", worksFor: "psg", workerType: "freelancer", email: catEmail } });
    made.crew.push(cat.id);
    const bulk = (who, ids) => who("/api/crew/app-invite", { method: "POST", body: JSON.stringify({ ids }) });
    ok((await bulk(m, [cat.id])).status === 403, "staff without Crew can't invite from the list");
    ok((await bulk(a, [])).status === 400, "inviting nobody is turned away");
    const many = await json(await bulk(a, [cat.id, noEmail.id, staffClash.id]));
    const res = id => many.results?.find(x => x.id === id);
    ok(res(cat.id)?.ok && res(cat.id)?.link?.startsWith("/invite/"), "the list invites someone with an email");
    ok(res(noEmail.id)?.ok === false && /email/i.test(res(noEmail.id)?.error ?? "") && res(staffClash.id)?.ok === false, "no email or a staff email: skipped with the reason, the rest still go");
    const listed = (await json(await a("/api/crew"))).find(x => x.id === cat.id);
    ok(listed?.appInvitedAt && !listed.userId, "the crew list shows they've been invited");

    const inv = await json(await a(`/api/crew/${c.id}/app-invite`, { method: "POST" }));
    ok(inv.link?.startsWith("/invite/") && inv.invitedAt && !inv.hasApp, "the invite (link to copy when email can't go)");
    const row = await db.userInvite.findFirst({ where: { email, usedAt: null }, orderBy: { createdAt: "desc" } });
    ok(row?.role === "crew" && row.crewId === c.id && JSON.parse(row.permissions).modules.length === 0, "a crew invite, for this person, with no modules");

    // Accept it
    const token = inv.link.split("/").pop();
    const info = await json(await anon(`/api/invites/${token}`));
    const pw = crypto.randomBytes(9).toString("hex");
    const acc = await anon(`/api/invites/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw, acceptTerms: true, termsVersion: info.terms?.version }) });
    ok(acc.status === 200, "they set their password");
    const u = await db.user.findUnique({ where: { email } });
    if (u) made.users.push(u.id);
    ok(u?.role === "crew" && JSON.parse(u.permissions).modules.length === 0 && (await db.crew.findUnique({ where: { id: c.id } })).userId === u?.id, "a crew login, linked to their crew record");
    ok((await json(await a(`/api/crew/${c.id}/app-invite`))).hasApp === true, "the profile says they have the app");
    ok((await a(`/api/crew/${c.id}/app-invite`, { method: "POST" })).status === 409, "no second invite once they have it");

    // Sign in as them
    const jar = new Map();
    const keep = res => { for (const ck of res.headers.getSetCookie()) { const [kv] = ck.split(";"); const [k, ...v] = kv.split("="); jar.set(k, v.join("=")); } };
    const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    let r = await fetch(`${BASE}/api/auth/csrf`); keep(r);
    const { csrfToken } = await r.json();
    r = await fetch(`${BASE}/api/auth/callback/credentials`, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded", cookie: cookie() }, body: new URLSearchParams({ csrfToken, email, password: pw, callbackUrl: BASE }) });
    keep(r);
    const me = (path, init = {}) => fetch(BASE + path, { ...init, redirect: "manual", headers: { ...(init.headers || {}), cookie: cookie(), "Content-Type": "application/json" } });

    // Shut out of the Hub
    for (const p of ["/api/productions", "/api/crew", "/api/finance/invoices", "/api/users", "/api/crew/plans"]) ok((await me(p)).status === 403, `crew login refused ${p}`);
    for (const p of ["/", "/productions", "/crew", "/finance"]) { const x = await me(p); ok([302, 303, 307, 308].includes(x.status) && (x.headers.get("location") ?? "").endsWith("/crew-app"), `crew login sent from ${p} to the crew app`); }
    ok((await me("/crew-app")).status === 200 && (await me("/crew-app/me")).status === 200, "the crew app opens");
    ok((await a("/api/crew-app/shifts")).status === 403, "the crew app API is for crew logins only");

    // Shifts
    const iso = n => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    const cell = { count: 1, call: "08:00", end: "18:00", split: null, notes: null, kit: null };
    const content = { days: [{ id: "x1", date: iso(3), label: "In" }, { id: "x2", date: iso(-3), label: "Old" }], roles: [{ id: "xr", role: "LX", type: "freelancer", kit: null }], cells: { "xr:x1": cell, "xr:x2": cell } };
    const plan = await db.crewPlan.create({ data: { name: "ZZ App job", status: "confirmed", content: JSON.stringify(content) } });
    const old = await db.crewPlan.create({ data: { name: "ZZ App old job", status: "confirmed", content: JSON.stringify(content) } });
    made.plans.push(plan.id, old.id);
    const tok = n => `zzapp${n}${Date.now()}abcdefghijklmnop`;
    const kNow = await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "xr", crewId: c.id, dayIds: JSON.stringify(["x1"]), status: "pencil", toldAt: new Date(), token: tok(1) } });
    await db.crewPlanPick.create({ data: { planId: old.id, roleId: "xr", crewId: c.id, dayIds: JSON.stringify(["x2"]), status: "confirmed", toldAt: new Date(), token: tok(2) } });
    await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "xr", crewId: noEmail.id, dayIds: JSON.stringify(["x1"]), status: "confirmed", toldAt: new Date(), token: tok(3) } });
    let s = await json(await me("/api/crew-app/shifts"));
    ok(s.shifts?.length === 1 && s.shifts[0].job === "ZZ App job" && s.shifts[0].canAnswer && s.shifts[0].status === "pencil", "their shift still to come, waiting for an answer (not a past one, not someone else's)");
    ok(!JSON.stringify(s).includes("ZZ App Bob") && !JSON.stringify(s).toLowerCase().includes("rate"), "nobody else's shifts, no rates");
    const ans = await me(`/api/crew-booking/${kNow.token}`, { method: "POST", body: JSON.stringify({ answer: "accepted" }) });
    s = await json(await me("/api/crew-app/shifts"));
    ok(ans.status === 200 && s.shifts[0].answer === "accepted" && !s.shifts[0].canAnswer, "they accept from the app");
    ok((await json(await me("/api/crew-app/me"))).name === "ZZ App Ann", "Me: their own details");
  } finally {
    await db.crewPlan.deleteMany({ where: { OR: [{ id: { in: made.plans } }, { name: { startsWith: "ZZ App " } }] } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    await db.userInvite.deleteMany({ where: { email: { in: [email, catEmail] } } }).catch(() => {});
    await db.termsAcceptance.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
