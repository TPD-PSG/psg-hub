import { run, BASE } from "./lib.mjs";

// Terms and conditions (2 Dec 2026): admins publish versions; new users agree when they accept
// their invite; everyone else is shown the terms (instead of the Hub) until they agree, and again
// whenever a new version is published.
export default () => run("terms", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const json = r => r.json();
  const made = { versionsBefore: null, inviteEmail: "terms.newcomer@example.test" };
  const html = async (who, url) => (await (await who(url, { headers: { accept: "text/html" } })).text()).replace(/<!-- -->/g, "");
  try {
    made.versionsBefore = (await db.termsVersion.findMany({ select: { id: true } })).map(v => v.id);
    if (made.versionsBefore.length) { ok(false, "the test needs a database with no terms published"); return; }
    const m = await login(member.email), a = await login(admin.email);
    const anon = (url, init) => fetch(BASE + url, init);
    const post = (who, url, body) => who(url, { method: "POST", body: JSON.stringify(body) });
    const T = "/api/admin/terms";

    // Before any are published
    ok((await json(await a(T))).versions.length === 0 && (await m(T)).status === 403, "admins look after the terms; members can't");
    ok((await json(await anon("/api/terms"))).terms === null, "no terms yet: nothing to agree to");
    ok(!(await html(m, "/")).includes("I agree"), "…and the Hub opens as usual");

    // Publishing
    ok((await post(a, T, { body: "Too short" })).status === 400, "the wording can't be empty");
    let r = await post(a, T, { title: "Hub terms of use", body: "# Using the Hub\n\nYou keep your password to yourself.\n\n- Don't share logins\n- Report anything odd" });
    let d = await json(r);
    ok(r.status === 201 && d.versions[0].version === 1 && d.versions[0].agreed === 1, "an admin publishes version 1 (and has agreed to it)");
    ok((await post(a, T, { title: "Hub terms of use", body: "# Using the Hub\n\nYou keep your password to yourself.\n\n- Don't share logins\n- Report anything odd" })).status === 409, "publishing the same wording again does nothing");
    const pub = await json(await anon("/api/terms"));
    ok(pub.terms?.version === 1 && pub.terms.title === "Hub terms of use", "anyone can read the current terms");
    const page = await (await anon("/terms")).text();
    ok(page.includes("Hub terms of use") && (page.includes("Don&#x27;t share logins") || page.includes("Don't share logins")), "the /terms page shows them without a login");

    // An existing user is asked at their next visit
    let home = await html(m, "/");
    ok(home.includes("I agree") && home.includes("Please read the terms and conditions") && home.includes("Using the Hub"), "an existing user sees the terms instead of the Hub");
    ok(home.includes("I have read and agree to the hub terms of use") && /type="checkbox"/.test(home) && /<button[^>]*disabled=""[^>]*>I agree<\/button>/.test(home), "…with a tick box; I agree waits until it's ticked");
    ok(!(await html(a, "/")).includes("I agree"), "…but not the admin who published them");
    ok(!(await html(m, "/report-incident/not-a-real-token")).includes("I have read and agree") && !(await html(m, "/crew-offer/not-a-real-token")).includes("I have read and agree"), "the QR incident form and crew offer links don't wait for the terms (audit 1 Dec)");
    ok((await post(m, "/api/terms/accept", { version: 99 })).status === 409, "only the current version can be agreed to");
    ok((await post(m, "/api/terms/accept", { version: 1 })).status === 200, "they agree");
    ok(!(await html(m, "/")).includes("I agree"), "…and the Hub opens");

    // A new user agrees when they sign up
    const token = "terms-test-invite-token-0123456789";
    await db.userInvite.create({ data: { token, email: made.inviteEmail, name: "Terms Newcomer", role: "member", expiresAt: new Date(Date.now() + 86400000) } });
    const inv = await json(await anon(`/api/invites/${token}`));
    ok(inv.terms?.version === 1 && inv.terms.title === "Hub terms of use", "the invite shows the terms to agree to");
    const accept = body => anon(`/api/invites/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    ok((await accept({ password: "a-long-password-1" })).status === 400, "signing up needs the tick");
    ok((await accept({ password: "a-long-password-1", acceptTerms: true, termsVersion: 0 })).status === 409, "…for the version that's current");
    ok((await db.user.count({ where: { email: made.inviteEmail } })) === 0, "no account is made without it");
    r = await accept({ password: "a-long-password-1", acceptTerms: true, termsVersion: 1 });
    const newbie = await db.user.findUnique({ where: { email: made.inviteEmail }, include: { termsAcceptances: true } });
    ok(r.status === 200 && newbie?.termsAcceptances[0]?.version === 1 && newbie.termsAcceptances[0].via === "signup", "with the tick, the account is made and their agreement recorded");

    // A new version: everyone agrees again
    d = await json(await post(a, T, { title: "Hub terms of use", body: "# Using the Hub\n\nYou keep your password to yourself.\n\nNew: photos you upload can be used in case studies." }));
    ok(d.versions[0].version === 2 && d.versions[1].agreed === 3, "version 2 is published; version 1 shows who agreed");
    home = await html(m, "/");
    ok(home.includes("I agree") && home.includes("have changed"), "people who agreed before are told the terms have changed");
    ok((await html(m, "/spaces/nowhere")).includes("I agree"), "every page waits, company spaces too");
    await post(m, "/api/terms/accept", { version: 2 });
    ok(!(await html(m, "/")).includes("I agree"), "agreeing to version 2 opens the Hub again");
    ok((await html(a, "/admin/terms")).includes("Current: version 2"), "Admin → Terms shows the current version");
  } catch (e) {
    ok(false, `threw: ${e instanceof Error ? e.stack : e}`);
  } finally {
    // Leave no terms behind: they'd stop every other test at the agree screen
    if (made.versionsBefore && !made.versionsBefore.length) {
      await db.termsAcceptance.deleteMany({}).catch(() => {});
      await db.termsVersion.deleteMany({}).catch(() => {});
    }
    await db.user.deleteMany({ where: { email: made.inviteEmail } }).catch(() => {});
    await db.userInvite.deleteMany({ where: { email: made.inviteEmail } }).catch(() => {});
  }
});
