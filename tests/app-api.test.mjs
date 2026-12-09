import crypto from "crypto";
import { run, BASE } from "./lib.mjs";

// PSG Hub / TWS Hub phone apps, stage 1 (9 Dec 2026): signing a phone in with an emailed code, the
// phone's own token working on the Hub's existing API with the same rules, Me, push tokens, ending a
// phone, and the offline queue never doing something twice. No email is sent (codes are put in the
// database here) and no push goes out (only the live site sends). Own test data, removed at the end.
const sha = s => crypto.createHash("sha256").update(s).digest("hex");

export default () => run("app-api", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const tag = crypto.randomBytes(3).toString("hex");
  const made = { entity: null, crew: null, crewUser: null };
  const post = (path, body, token) => fetch(BASE + path, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  const get = (path, token) => fetch(BASE + path, { redirect: "manual", headers: token ? { Authorization: `Bearer ${token}` } : {} });
  // A code as the Hub would make it (the email itself isn't sent in tests)
  const giveCode = async (email, code) => {
    await db.appSignInCode.updateMany({ where: { email, usedAt: null }, data: { usedAt: new Date() } });
    await db.appSignInCode.create({ data: { email, codeHash: sha(`${email}:${code}`), expiresAt: new Date(Date.now() + 600_000) } });
  };
  const signIn = async (email, app = "psg") => { await giveCode(email, "123456"); return json(await post("/api/app/v1/auth/verify", { email, code: "123456", app, deviceName: "Test phone", platform: "ios" })); };
  try {
    // Asking for a code: same answer for a real login and an unknown address
    let r = await post("/api/app/v1/auth/code", { email: member.email, app: "psg" });
    let d = await json(r);
    ok(r.status === 200 && /code is on its way/.test(d.message), "asking for a code works for a real login");
    const madeCode = await db.appSignInCode.findFirst({ where: { email: member.email, usedAt: null } });
    ok(!!madeCode && madeCode.codeHash.length === 64 && !/^\d{6}$/.test(madeCode.codeHash), "a code is made and only its hash kept");
    r = await post("/api/app/v1/auth/code", { email: `nobody-${tag}@example.test`, app: "psg" });
    ok(r.status === 200 && (await json(r)).message === d.message, "an unknown address gets the same answer");
    ok(!(await db.appSignInCode.findFirst({ where: { email: `nobody-${tag}@example.test` } })), "…and no code is made for it");
    ok((await post("/api/app/v1/auth/code", { email: client.email, app: "psg" })).status === 200 && !(await db.appSignInCode.findFirst({ where: { email: client.email, usedAt: null } })), "clients don't use the app: no code");

    // Wrong code, then the right one
    await giveCode(member.email, "654321");
    r = await post("/api/app/v1/auth/verify", { email: member.email, code: "111111", app: "psg" });
    ok(r.status === 400, "a wrong code is refused");
    ok((await db.appSignInCode.findFirst({ where: { email: member.email, usedAt: null } })).attempts === 1, "…and counted");
    r = await post("/api/app/v1/auth/verify", { email: member.email, code: "654321", app: "psg", deviceName: "Test phone", platform: "ios" });
    d = await json(r);
    const token = d.token;
    ok(r.status === 200 && /^hubapp_/.test(token) && d.me?.id === member.id && d.me.thisApp === "psg", "the right code signs the phone in");
    ok(d.me?.modules?.includes("productions") && !d.me.modules.includes("finance") && d.me.apps?.includes("psg"), "Me says what they can open (as their Hub permissions)");
    ok((await post("/api/app/v1/auth/verify", { email: member.email, code: "654321", app: "psg" })).status === 400, "a code works once only");
    const dev = await db.appDevice.findFirst({ where: { userId: member.id, revokedAt: null } });
    ok(dev && dev.tokenHash === sha(token) && dev.platform === "ios" && dev.name === "Test phone", "only the token's hash is kept, with the phone's name");

    // Too many tries
    await giveCode(member.email, "222222");
    for (let i = 0; i < 5; i++) await post("/api/app/v1/auth/verify", { email: member.email, code: "999999", app: "psg" });
    ok((await post("/api/app/v1/auth/verify", { email: member.email, code: "222222", app: "psg" })).status === 429, "after 5 wrong tries even the right code needs a new one");

    // The token works on the Hub's own API, with the same rules as the website
    r = await get("/api/app/v1/me", token);
    ok(r.status === 200 && (await json(r)).email === member.email, "Me works with the phone's token");
    ok((await get("/api/notifications", token)).status === 200, "the Hub's existing API works with the token");
    ok((await get("/api/invoices", token)).status === 403, "…and its rules apply (no Finance for this login)");
    ok((await get("/api/app/v1/me", "hubapp_not-a-real-token")).status === 401, "a made-up token is refused");
    ok((await get("/api/notifications", "hubapp_not-a-real-token")).status === 401, "…on the rest of the API too (not sent to the sign-in page)");
    ok((await get("/api/app/v1/me")).status === 401, "no token: a plain 'sign in first'");

    // Push token
    ok((await post("/api/app/v1/push-token", { token: "not a token" }, token)).status === 400, "only real push tokens are saved");
    r = await post("/api/app/v1/push-token", { token: `ExponentPushToken[test-${tag}]` }, token);
    ok(r.status === 200 && (await db.appDevice.findUnique({ where: { id: dev.id } })).pushToken === `ExponentPushToken[test-${tag}]`, "the phone's push token is saved");

    // A second phone; the list of phones
    const second = await signIn(member.email);
    r = await get("/api/app/v1/devices", token);
    d = await json(r);
    ok(d.devices?.length === 2 && d.devices.filter(x => x.thisPhone).length === 1 && d.devices.some(x => x.push) && !JSON.stringify(d).includes("ExponentPushToken"), "they see their phones (which is this one, which get push), never the push tokens");

    // The offline queue: done once, however many times it's sent
    const key = `test-${tag}-a`;
    const send = () => post("/api/app/v1/sync", { key, method: "PUT", path: "/api/notifications" }, token);
    r = await send();
    d = await json(r);
    const first = d.status;
    r = await send();
    d = await json(r);
    ok(d.replayed === true && d.status === first, "sent twice: the second time gives back the first answer without doing it again");
    ok((await db.appRequest.count({ where: { deviceId: dev.id, key } })) === 1, "…kept once");
    ok((await post("/api/app/v1/sync", { key, method: "POST", path: "/api/tasks", json: {} }, token)).status === 409, "a key can't be reused for something else");
    ok((await post("/api/app/v1/sync", { key: `test-${tag}-b`, method: "POST", path: "/api/app/v1/sync", json: {} }, token)).status === 400, "it can't send to itself");
    ok((await post("/api/app/v1/sync", { key: `test-${tag}-c`, method: "POST", path: "/api/../api/invoices", json: {} }, token)).status === 400, "…or to a path with ../ in it");
    r = await post("/api/app/v1/sync", { key: `test-${tag}-d`, method: "POST", path: "/api/invoices", json: {} }, token);
    d = await json(r);
    ok(r.status === 200 && d.status === 403, "what it sends gets the person's own rules (Finance refused)");

    // Signing out ends that phone only
    r = await post("/api/app/v1/auth/sign-out", {}, token);
    ok(r.status === 200 && (await get("/api/app/v1/me", token)).status === 401, "signing out ends the token");
    ok((await db.appDevice.findUnique({ where: { id: dev.id } })).pushToken === null, "…and stops push to it");
    ok((await get("/api/app/v1/me", second.token)).status === 200, "the other phone stays signed in");

    // An admin can end someone's phone (lost phone); someone else can't
    const secondDev = await db.appDevice.findFirst({ where: { userId: member.id, revokedAt: null } });
    const f = await login(free.email);
    ok((await f(`/api/app/v1/devices/${secondDev.id}`, { method: "DELETE" })).status === 404, "nobody else can end your phone");
    const a = await login(admin.email);
    d = await json(await a(`/api/app/v1/devices?userId=${member.id}`));
    ok(d.devices?.length === 1, "an admin sees someone's phones");
    ok((await a(`/api/app/v1/devices/${secondDev.id}`, { method: "DELETE" })).status === 200 && (await get("/api/app/v1/me", second.token)).status === 401, "an admin can end it");

    // Deactivated: every phone stops
    const third = await signIn(member.email);
    await db.user.update({ where: { id: member.id }, data: { deactivatedAt: new Date() } });
    ok((await get("/api/app/v1/me", third.token)).status === 401, "a deactivated login's phones stop working");
    await db.user.update({ where: { id: member.id }, data: { deactivatedAt: null } });

    // Which app: a TWS person uses TWS Hub, not PSG Hub; admins both
    made.entity = await db.entity.create({ data: { name: `ZZ App workshop ${tag}`, slug: `zz-app-${tag}`, hasSpace: true, spaceKind: "workshop" } });
    await db.user.update({ where: { id: member.id }, data: { homeEntityId: made.entity.id } });
    r = await post("/api/app/v1/auth/verify", { email: member.email, code: "000000", app: "psg" });
    await giveCode(member.email, "333333");
    r = await post("/api/app/v1/auth/verify", { email: member.email, code: "333333", app: "psg" });
    ok(r.status === 403, "TWS staff can't sign in to PSG Hub");
    d = await signIn(member.email, "tws");
    ok(/^hubapp_/.test(d.token ?? "") && d.me?.thisApp === "tws" && d.me.apps.join() === "tws" && d.me.homeCompany?.kind === "workshop", "…they sign in to TWS Hub");
    await db.user.update({ where: { id: member.id }, data: { homeEntityId: null } });
    ok((await get("/api/app/v1/me", d.token)).status === 403, "moved back to PSG: the TWS Hub sign-in no longer fits");
    d = await signIn(admin.email, "tws");
    ok(d.me?.apps?.join() === "psg,tws", "admins can use both apps");

    // Crew logins: same login in both apps if they work for both
    made.crewUser = await db.user.create({ data: { email: `app-crew-${tag}@example.test`, name: `ZZ App crew ${tag}`, role: "crew", passwordHash: "x", permissions: JSON.stringify({ modules: [], allProductions: false, entityIds: [] }) } });
    made.crew = await db.crew.create({ data: { name: `ZZ App crew ${tag}`, email: `app-crew-${tag}@example.test`, discipline: "Stage crew", workerType: "crew", worksFor: "both", userId: made.crewUser.id } });
    d = await signIn(made.crewUser.email, "psg");
    ok(d.me?.apps?.join() === "psg,tws" && d.me.crew?.worksFor === "both" && d.me.modules.length === 0, "crew working for both: one login, both apps, no Hub modules");
    ok((await get("/api/crew-app/shifts", d.token)).status === 200, "the crew app's API works with the phone's token");
    ok((await get("/api/tasks", d.token)).status === 403, "…but the rest of the Hub stays closed to crew logins");
    const ann = await anon("/api/app/v1/me");
    ok(ann.status === 401, "signed out, Me answers 401");
  } finally {
    const ids = [...users.map(u => u.id), made.crewUser?.id].filter(Boolean);
    await db.appDevice.deleteMany({ where: { userId: { in: ids } } }).catch(() => {});
    await db.appSignInCode.deleteMany({ where: { OR: [{ email: { in: users.map(u => u.email) } }, { email: { contains: `-${tag}@example.test` } }] } }).catch(() => {});
    await db.user.updateMany({ where: { id: member.id }, data: { homeEntityId: null, deactivatedAt: null } }).catch(() => {});
    if (made.crew) await db.crew.delete({ where: { id: made.crew.id } }).catch(() => {});
    if (made.crewUser) {
      await db.notification.deleteMany({ where: { userId: made.crewUser.id } }).catch(() => {});
      await db.user.delete({ where: { id: made.crewUser.id } }).catch(() => {});
    }
    if (made.entity) await db.entity.delete({ where: { id: made.entity.id } }).catch(() => {});
  }
});
