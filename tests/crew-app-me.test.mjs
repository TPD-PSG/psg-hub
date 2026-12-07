import crypto from "crypto";
import { run, BASE } from "./lib.mjs";

// Replacing TeamTrack, stage 3d (7 Dec 2026): Me in the crew app. Their own tickets (added with a
// photo of the card, removed only if they added them) and the days they can't work (the PM is told
// when that clashes with a booking). Own test data (example.test), removed at the end. No real email.
export default () => run("crew-app-me", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const admin = users[3];
  const json = r => r.json().catch(() => ({}));
  const tag = crypto.randomBytes(4).toString("hex");
  const email = `crew-me-${tag}@example.test`;
  const made = { crew: [], plans: [], users: [] };
  try {
    const a = await login(admin.email);
    const c = await db.crew.create({ data: { name: "ZZ Me Ann", discipline: "LX", worksFor: "psg", workerType: "crew", email } });
    made.crew.push(c.id);
    const officeTicket = await db.crewQualification.create({ data: { crewId: c.id, kind: "ipaf", title: "ZZ IPAF 3a", expiresAt: new Date(Date.now() + 20 * 86_400_000) } });
    const officeDays = await db.crewUnavailable.create({ data: { crewId: c.id, startDate: new Date(Date.now() + 40 * 86_400_000), endDate: new Date(Date.now() + 41 * 86_400_000), reason: "Holiday", addedById: admin.id } });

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
    const me = (path, init = {}) => fetch(BASE + path, { ...init, redirect: "manual", headers: { ...(init.headers || {}), cookie: cookie(), ...(init.body instanceof FormData ? {} : { "Content-Type": "application/json" }) } });

    ok((await a("/api/crew-app/me/tickets")).status === 403 && (await a("/api/crew-app/me/days-off")).status === 403, "for crew logins only");

    // Tickets
    let t = await json(await me("/api/crew-app/me/tickets"));
    ok(t.tickets?.length === 1 && t.tickets[0].state === "expiring" && !t.tickets[0].canRemove && t.kinds?.length > 5, "their tickets: one from the office, running out soon, theirs to see not remove");
    const form = (withFile = true) => {
      const fd = new FormData();
      fd.set("kind", "pasma"); fd.set("title", "ZZ PASMA towers"); fd.set("expiresAt", new Date(Date.now() + 400 * 86_400_000).toISOString().slice(0, 10));
      if (withFile) fd.set("file", new Blob([Buffer.from("%PDF-1.4 test")], { type: "application/pdf" }), "pasma.pdf");
      return fd;
    };
    ok((await me("/api/crew-app/me/tickets", { method: "POST", body: form(false) })).status === 400, "a new ticket needs a copy of the card");
    const added = await me("/api/crew-app/me/tickets", { method: "POST", body: form() });
    t = await json(added);
    const mine = t.tickets?.find(x => x.title === "ZZ PASMA towers");
    ok(added.status === 201 && mine?.hasCopy && mine.canRemove && mine.state === "valid", "they add a ticket with its copy");
    const profile = await json(await a(`/api/crew/${c.id}/profile`));
    ok(JSON.stringify(profile).includes("ZZ PASMA towers"), "it's on their profile in the Hub");
    ok((await me(`/api/crew-app/me/tickets?id=${officeTicket.id}`, { method: "DELETE" })).status === 403, "can't remove one the office added");
    ok((await me(`/api/crew-app/me/tickets?id=${mine.id}`, { method: "DELETE" })).status === 200 && !(await db.crewQualification.findUnique({ where: { id: mine.id } })), "removes their own");

    // Days off
    const iso = n => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    const cell = { count: 1, call: "08:00", end: "18:00", split: null, notes: null, kit: null };
    const content = { days: [{ id: "m1", date: iso(10), label: "" }], roles: [{ id: "mr", role: "LX", type: "crew", kit: null }], cells: { "mr:m1": cell } };
    const plan = await db.crewPlan.create({ data: { name: "ZZ Me job", status: "confirmed", pmId: admin.id, content: JSON.stringify(content) } });
    made.plans.push(plan.id);
    await db.crewPlanPick.create({ data: { planId: plan.id, roleId: "mr", crewId: c.id, dayIds: JSON.stringify(["m1"]), status: "pencil", toldAt: new Date(), token: `zzme${Date.now()}abcdefghijklmnopq` } });

    let dOff = await json(await me("/api/crew-app/me/days-off"));
    ok(dOff.daysOff?.length === 1 && dOff.daysOff[0].reason === "Holiday" && !dOff.daysOff[0].canRemove, "their days off, including the office's");
    ok((await me("/api/crew-app/me/days-off", { method: "POST", body: JSON.stringify({ startDate: iso(-5), endDate: iso(-4) }) })).status === 400, "not days that have gone");
    ok((await me("/api/crew-app/me/days-off", { method: "POST", body: JSON.stringify({ startDate: iso(12), endDate: iso(11) }) })).status === 400, "the last day can't be before the first");
    const p = await me("/api/crew-app/me/days-off", { method: "POST", body: JSON.stringify({ startDate: iso(9), endDate: iso(11), reason: "Wedding" }) });
    dOff = await json(p);
    const block = dOff.daysOff?.find(x => x.reason === "Wedding");
    ok(p.status === 201 && block?.canRemove && dOff.clashes?.length === 1 && dOff.clashes[0].job === "ZZ Me job", "adding days over a pencilled job warns them");
    ok(!!(await db.notification.findFirst({ where: { userId: admin.id, title: { contains: "ZZ Me Ann says they can't work" } } })), "and tells the PM");
    ok((await me(`/api/crew-app/me/days-off?id=${officeDays.id}`, { method: "DELETE" })).status === 403, "can't remove the office's");
    ok((await me(`/api/crew-app/me/days-off?id=${block.id}`, { method: "DELETE" })).status === 200, "removes their own");
    ok((await me("/crew-app/me")).status === 200, "Me opens");
  } finally {
    await db.notification.deleteMany({ where: { title: { contains: "ZZ Me Ann" } } }).catch(() => {});
    await db.crewPlan.deleteMany({ where: { OR: [{ id: { in: made.plans } }, { name: "ZZ Me job" }] } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    await db.userInvite.deleteMany({ where: { email } }).catch(() => {});
    await db.termsAcceptance.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
