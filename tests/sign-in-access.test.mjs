import { run, BASE } from "./lib.mjs";
import { createRequire } from "module";
const require = createRequire(process.cwd() + "/package.json");
const { hash } = require("bcryptjs");

// Round 5 audit, step 2 (13 Dec 2026): two-step sign-in for staff (website and phone app), sessions
// ended by a password change, setup-first for staff without it, clients' records staff-only, settings
// keys, changes from other websites refused, safe sign-in redirects. No email is sent.
export default () => run("sign-in-access", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, client, member, admin] = users;
  const T = await import("../lib/totpCore.ts");
  const made = { users: [], codes: [], devices: [] };
  const PW = "zz-Example-pass-1";
  // A sign-in by hand (not the shared helper, which adds the code itself)
  const rawLogin = async (email, password, code) => {
    const jar = new Map();
    const keep = res => { for (const c of res.headers.getSetCookie()) { const [kv] = c.split(";"); const [k, ...v] = kv.split("="); jar.set(k, v.join("=")); } };
    const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    let r = await fetch(`${BASE}/api/auth/csrf`); keep(r);
    const { csrfToken } = await r.json();
    r = await fetch(`${BASE}/api/auth/callback/credentials`, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded", cookie: cookie() }, body: new URLSearchParams({ csrfToken, email, password, callbackUrl: BASE, ...(code ? { code } : {}) }) });
    keep(r);
    const loc = r.headers.get("location") ?? "";
    const fn = (path, init = {}) => fetch(BASE + path, { ...init, redirect: "manual", headers: { ...(init.headers || {}), cookie: cookie(), "Content-Type": "application/json" } });
    const s = await (await fn("/api/auth/session")).json().catch(() => null);
    return { fn, signedIn: !!s?.user, loc };
  };
  try {
    // ── The codes themselves ───────────────────────────────────────────────
    const rfc = T.base32Encode(Buffer.from("12345678901234567890"));
    ok(rfc === "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ" && T.base32Decode(rfc).toString() === "12345678901234567890", "base32 there and back");
    ok(T.codeAt(rfc, 1) === "287082" && T.codeAt(rfc, Math.floor(1111111109 / 30)) === "081804", "codes match the standard's test values (RFC 6238)");
    const now = Date.now(), step = T.stepNow(now);
    ok(T.checkCode(rfc, T.codeAt(rfc, step), null, now) === step && T.checkCode(rfc, T.codeAt(rfc, step - 1), null, now) === step - 1, "this moment's code and the one before both work (clocks drift)");
    ok(T.checkCode(rfc, T.codeAt(rfc, step - 3), null, now) === null && T.checkCode(rfc, "12345", null, now) === null, "old codes and bad input don't");
    ok(T.checkCode(rfc, T.codeAt(rfc, step), step, now) === null, "a code already used doesn't work again");
    const { codes, stored } = T.newRecoveryCodes();
    const left = T.spendRecovery(stored, codes[3].toUpperCase());
    ok(codes.length === 10 && JSON.parse(left).length === 9 && T.spendRecovery(left, codes[3]) === null, "a recovery code works once, whatever its capitals");
    ok(T.needsTwoStep("admin") && T.needsTwoStep("member") && !T.needsTwoStep("crew") && !T.needsTwoStep("freelancer") && !T.needsTwoStep("client"), "every staff login needs it; crew, freelancers and clients don't");
    const P = await import("../lib/permissions.ts");
    ok(!P.parsePerms(null).modules.includes("finance"), "a login with no permissions saved doesn't get Finance");

    // ── Website sign-in ────────────────────────────────────────────────────
    const secret = T.newSecret();
    const staff = await db.user.create({ data: { email: "zz-two-step@example.test", name: "ZZ Example Two-step", role: "member", passwordHash: await hash(PW, 10), permissions: JSON.stringify({ modules: ["productions"], allProductions: false }), totpSecret: secret, totpOnAt: new Date() } });
    made.users.push(staff.id);
    let a = await rawLogin(staff.email, PW);
    ok(!a.signedIn && /two-step/.test(a.loc), "staff with two-step on: the password alone isn't enough (the form asks for the code)");
    a = await rawLogin(staff.email, PW, "000000");
    ok(!a.signedIn && /two-step-wrong/.test(a.loc), "a wrong code is refused");
    a = await rawLogin(staff.email, PW, T.codeAt(secret, T.stepNow()));
    ok(a.signedIn, "password and the app's code: signed in");
    const again = await rawLogin(staff.email, PW, T.codeAt(secret, T.stepNow()));
    ok(!again.signedIn, "the same code can't be used for a second sign-in");
    const rc = T.newRecoveryCodes();
    await db.user.update({ where: { id: staff.id }, data: { totpRecovery: rc.stored } });
    ok((await rawLogin(staff.email, PW, rc.codes[0])).signedIn && !(await rawLogin(staff.email, PW, rc.codes[0])).signedIn, "a recovery code signs in once");
    const fresh = await db.user.create({ data: { email: "zz-no-two-step@example.test", name: "ZZ Example New", role: "member", passwordHash: await hash(PW, 10), permissions: JSON.stringify({ modules: ["productions"], allProductions: false }) } });
    made.users.push(fresh.id);
    const n = await rawLogin(fresh.email, PW);
    ok(n.signedIn, "staff without it yet can sign in with a password…");
    let r = await n.fn("/api/productions");
    ok(r.status === 403 && (await r.json()).twoStep === true, "…but can't use the Hub until it's set up");
    r = await n.fn("/productions");
    ok(r.status === 307 && (r.headers.get("location") ?? "").endsWith("/two-step"), "pages go to the set-up page");
    r = await n.fn("/api/two-step");
    const st = await r.json();
    ok(r.status === 200 && st.on === false && st.needed === true, "the set-up page's own look-up works");
    r = await n.fn("/api/two-step", { method: "POST", body: JSON.stringify({ action: "start" }) });
    const setup = await r.json();
    ok(r.status === 200 && /^data:image\/png;base64,/.test(setup.qr) && setup.url.startsWith("otpauth://totp/"), "set-up gives a QR code");
    r = await n.fn("/api/two-step", { method: "POST", body: JSON.stringify({ action: "confirm", code: "111111" }) });
    ok(r.status === 400, "a wrong code doesn't turn it on");
    r = await n.fn("/api/two-step", { method: "POST", body: JSON.stringify({ action: "confirm", code: T.codeAt(setup.secret, T.stepNow()) }) });
    const done = await r.json();
    const after = await db.user.findUnique({ where: { id: fresh.id } });
    ok(r.status === 200 && done.codes?.length === 10 && !!after.totpOnAt && after.totpPending === null && after.totpSecret !== setup.secret, "the right code turns it on, gives 10 recovery codes, and keeps the secret sealed");
    // 14 Dec: straight after, the same sign-in opens the Hub (it used to go back to the set-up page)
    r = await n.fn("/productions");
    ok(r.status === 200, "straight after turning it on, the same sign-in opens the Hub's pages");
    r = await n.fn("/api/productions");
    ok(r.status === 200, "…and its look-ups");
    const crew = await db.user.findUnique({ where: { email: freelancer.email } });
    ok(!crew.totpOnAt && (await (await login(freelancer.email))("/api/two-step")).status === 200, "freelancers aren't made to set it up");

    // ── Phone app sign-in ──────────────────────────────────────────────────
    const C = await import("../lib/appAuthCore.ts");
    const appCodeRow = async email => { const x = await db.appSignInCode.create({ data: { email, codeHash: C.codeHash(email, "123456"), expiresAt: new Date(Date.now() + 600e3) } }); made.codes.push(x.id); };
    const verify = body => anon("/api/app/v1/auth/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ app: "psg", ...body }) });
    await db.user.update({ where: { id: staff.id }, data: { totpLastStep: null } });
    await appCodeRow(staff.email);
    r = await verify({ email: staff.email, code: "123456", appCode: "" });
    ok(r.status === 401 && (await r.json()).twoStep === true, "app: staff need the authenticator code after the emailed one");
    r = await verify({ email: staff.email, code: "123456", appCode: T.codeAt(secret, T.stepNow()) });
    const appOk = await r.json();
    ok(r.status === 200 && !!appOk.token, "app: both codes sign the phone in (the emailed code still worked)");
    const dev = await db.appDevice.findFirst({ where: { userId: staff.id }, orderBy: { id: "desc" } });
    if (dev) made.devices.push(dev.id);
    const noSetup = await db.user.create({ data: { email: "zz-app-no-two-step@example.test", name: "ZZ Example App", role: "member", passwordHash: "!", permissions: JSON.stringify({ modules: ["productions"], allProductions: false }) } });
    made.users.push(noSetup.id);
    await appCodeRow(noSetup.email);
    r = await verify({ email: noSetup.email, code: "123456", appCode: "" });
    ok(r.status === 403, "app: staff without two-step set up are sent to the website first");
    // App tokens: unused for 60 days, ended
    await db.appDevice.update({ where: { id: dev.id }, data: { lastUsedAt: new Date(Date.now() - 61 * 86400e3) } });
    r = await anon("/api/app/v1/me", { headers: { authorization: `Bearer ${appOk.token}` } });
    ok(r.status === 401 && !!(await db.appDevice.findUnique({ where: { id: dev.id } })).revokedAt, "app: a phone not used for 60 days is signed out");

    // ── A password change ends other sign-ins ──────────────────────────────
    const d2 = await db.appDevice.create({ data: { userId: staff.id, tokenHash: "zz-test-" + Date.now(), app: "psg" } });
    made.devices.push(d2.id);
    const s2 = await rawLogin(staff.email, PW, T.codeAt(secret, T.stepNow() + 1) === T.codeAt(secret, T.stepNow()) ? "" : T.codeAt(secret, T.stepNow() + 1));
    r = s2.signedIn ? await s2.fn("/api/users/me/password", { method: "PUT", body: JSON.stringify({ currentPassword: PW, newPassword: PW + "x" }) }) : null;
    const u2 = await db.user.findUnique({ where: { id: staff.id } });
    ok(r?.status === 200 && !!u2.sessionsFrom && !!(await db.appDevice.findUnique({ where: { id: d2.id } })).revokedAt, "a password change marks old sign-ins to end and signs phones out");

    // ── Access ─────────────────────────────────────────────────────────────
    const anyClient = await db.client.findFirst({ select: { id: true } });
    const asClient = await login(client.email), asFree = await login(freelancer.email), asAdmin = await login(admin.email);
    if (anyClient) {
      ok((await asClient(`/api/clients/${anyClient.id}`)).status === 403 && (await asFree(`/api/clients/${anyClient.id}`)).status === 403, "client and freelancer logins can't open a client's record");
      ok((await asAdmin(`/api/clients/${anyClient.id}`)).status === 200, "staff can");
    }
    ok((await asClient("/api/clients")).status === 403, "or the clients list");
    const anyContact = await db.contact.findFirst({ select: { id: true } });
    if (anyContact) ok((await asClient(`/api/contacts/${anyContact.id}`, { method: "DELETE" })).status === 403, "a client login can't delete a contact");
    r = await asFree("/api/settings");
    const keys = Object.keys(await r.json().catch(() => ({})));
    ok(r.status === 200 && !keys.some(k => k.startsWith("wise.") || k.startsWith("finance.") || k.startsWith("sage.")), "non-admins only get the settings the pages need");
    r = await asAdmin("/api/two-step", { method: "POST", headers: { origin: "https://evil.example.test" }, body: JSON.stringify({ action: "start" }) });
    ok(r.status === 403, "a change sent from another website is refused");
    r = await asAdmin("/login?callbackUrl=%2F%5Cevil.example.test");
    ok(r.status === 307 && new URL(r.headers.get("location"), BASE).origin === new URL(BASE).origin, "the sign-in page won't send you to another website");
  } finally {
    if (made.devices.length) await db.appDevice.deleteMany({ where: { id: { in: made.devices } } });
    await db.appDevice.deleteMany({ where: { userId: { in: made.users } } });
    if (made.codes.length) await db.appSignInCode.deleteMany({ where: { id: { in: made.codes } } });
    await db.appSignInCode.deleteMany({ where: { email: { in: ["zz-two-step@example.test", "zz-app-no-two-step@example.test"] } } });
    if (made.users.length) await db.user.deleteMany({ where: { id: { in: made.users } } });
  }
});
