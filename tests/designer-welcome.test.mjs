import { run } from "./lib.mjs";

// A designer added to a build is welcomed (2 Dec 2026): their private portal link and, if they don't
// have a Hub login, an invite to set one up, in one email (email isn't set up in tests, so this
// checks the invite, the link and the record). Once per designer per build.
export default () => run("designer-welcome", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, member] = users;
  const json = r => r.json();
  const made = { entity: null, emails: ["new.designer@example.test", "late.designer@example.test", "staff.designer@example.test", "gone.designer@example.test"] };
  try {
    made.entity = await db.entity.create({ data: { name: "Welcome test workshop", slug: "welcome-test", hasSpace: true } });
    const job = await db.job.create({ data: { number: "J-2099-921", title: "Welcome test castle", jobType: "workshop", entityId: made.entity.id, stage: "confirmation" } });
    const m = await login(member.email);
    const post = (url, body, method = "POST") => m(url, { method, body: JSON.stringify(body) });
    const C = `/api/jobs/${job.id}/contacts`;

    let r = await post(C, { role: "designer", name: "Nina Newdesigner", email: "New.Designer@example.test" });
    let list = await json(r);
    const nina = list.find(c => c.name === "Nina Newdesigner");
    const inv = await db.userInvite.findFirst({ where: { email: "new.designer@example.test", usedAt: null } });
    ok(r.status === 201 && nina.welcomedAt && nina.portalToken, "a new designer is welcomed straight away, with a private portal link");
    ok(inv?.role === "client" && !inv.clientId, "…and invited to set up a designer login");
    await post(`${C}/${nina.id}`, { phone: "07700 900111" }, "PATCH");
    ok((await db.userInvite.count({ where: { email: "new.designer@example.test" } })) === 1, "editing them later doesn't welcome them again");

    // Someone with a Hub login already: no invite, a Hub notification instead
    list = await json(await post(C, { role: "assistant_designer", name: "Cleo Client", email: client.email }));
    const cleo = list.find(c => c.name === "Cleo Client");
    ok(cleo.welcomedAt && (await db.userInvite.count({ where: { email: client.email.toLowerCase(), usedAt: null, createdAt: { gte: new Date(Date.now() - 60000) } } })) === 0, "a designer who already has a login isn't invited again");
    ok((await db.notification.count({ where: { userId: client.id, title: "You're the designer on Welcome test castle" } })) === 1, "…they get a Hub notification instead");

    // Other roles aren't welcomed; a designer given an email later is
    list = await json(await post(C, { role: "production_manager", name: "Pat Manager", email: "pat.pm@example.test" }));
    ok(!list.find(c => c.name === "Pat Manager").welcomedAt && !(await db.userInvite.count({ where: { email: "pat.pm@example.test" } })), "a production manager isn't sent anything");
    list = await json(await post(C, { role: "designer", name: "Lee Late" }));
    const lee = list.find(c => c.name === "Lee Late");
    ok(!lee.welcomedAt, "a designer with no email can't be welcomed yet");
    const upd = await json(await post(`${C}/${lee.id}`, { email: "late.designer@example.test" }, "PATCH"));
    ok(upd.welcomedAt && (await db.userInvite.count({ where: { email: "late.designer@example.test" } })) === 1, "…and is welcomed once their email is added");

    // Already invited as TWS staff: they still get a designer invite, not the staff one (audit 1 Dec)
    await db.userInvite.create({ data: { token: "welcome-test-staff-invite-0123456789", email: "staff.designer@example.test", name: "Sam Staff", role: "freelancer", homeEntityId: made.entity.id, expiresAt: new Date(Date.now() + 86400000) } });
    await post(C, { role: "designer", name: "Sam Staff", email: "staff.designer@example.test" });
    ok((await db.userInvite.count({ where: { email: "staff.designer@example.test", role: "client", usedAt: null } })) === 1, "someone already invited as staff gets a designer invite of their own");
    // A deactivated account with that email: the portal link, but no invite they couldn't accept
    made.gone = await db.user.create({ data: { name: "Gone Designer", email: "gone.designer@example.test", role: "client", passwordHash: "x", deactivatedAt: new Date() } });
    list = await json(await post(C, { role: "designer", name: "Gone Designer", email: "gone.designer@example.test" }));
    ok(list.find(c => c.name === "Gone Designer").welcomedAt && (await db.userInvite.count({ where: { email: "gone.designer@example.test" } })) === 0, "a deactivated account isn't sent an invite it couldn't accept");

    // Capitals in emails (1 Dec): a contact typed with capitals is saved in lower case, so the
    // designer's login finds their builds; and signing in works whatever capitals are typed
    list = await json(await post(C, { role: "designer", name: "Mixed Case", email: "Mixed.Case@Example.test" }));
    ok(list.find(c => c.name === "Mixed Case").email === "mixed.case@example.test", "a contact's email is saved in lower case");
    await db.jobContact.updateMany({ where: { jobId: job.id, email: "mixed.case@example.test" }, data: { email: client.email.toLowerCase() } });
    const shouty = await login(client.email.toUpperCase());
    const home = await shouty("/");
    ok(home.status === 307 && /\/designer/.test(home.headers.get("location") ?? ""), "a designer signing in with capitals gets in, and lands on their designer portal");
    const mine = await json(await shouty("/api/designer"));
    ok(mine.builds?.some(b => b.id === job.id), "…which lists the build they're the designer on");
  } catch (e) {
    ok(false, `threw: ${e instanceof Error ? e.stack : e}`);
  } finally {
    if (made.entity) { await db.job.deleteMany({ where: { entityId: made.entity.id } }); await db.entity.delete({ where: { id: made.entity.id } }).catch(() => {}); }
    await db.userInvite.deleteMany({ where: { email: { in: [...made.emails, "pat.pm@example.test"] } } }).catch(() => {});
    if (made.gone) await db.user.delete({ where: { id: made.gone.id } }).catch(() => {});
    await db.userInvite.deleteMany({ where: { email: "mixed.case@example.test" } }).catch(() => {});
    await db.notification.deleteMany({ where: { title: "You're the designer on Welcome test castle" } }).catch(() => {});
  }
});
