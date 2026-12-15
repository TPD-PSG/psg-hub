// Shared setup for the API tests: creates throwaway users (…@example.test) with a random password,
// signs them in, and deletes everything afterwards. Runs only against a local dev server.
import { createRequire } from "module";
import crypto from "crypto";
const require = createRequire(process.cwd() + "/package.json");
const { createPrismaClient } = require("./lib/prisma-client.js");
const { hash } = require("bcryptjs");

export const BASE = process.env.TEST_BASE_URL ?? "http://localhost:3000";
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) {
  console.error(`Refusing to run tests against ${BASE}: they create and delete users. Use a local dev server.`);
  process.exit(2);
}

import { codeAt, stepNow } from "../lib/totpCore.ts";
const TEST_TOTP = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP"; // test logins only

/** A throwaway staff login's authenticator code (setting a test secret if it has none), or undefined. */
async function testTotp(db, email) {
  if (!String(email).toLowerCase().endsWith("@example.test")) return undefined;
  const u = (await db.user.findUnique({ where: { email }, select: { id: true, role: true, totpOnAt: true, totpSecret: true } }))
    ?? (await db.user.findMany({ where: { email: { endsWith: "@example.test" } }, select: { id: true, email: true, role: true, totpOnAt: true, totpSecret: true } })).find(x => x.email.toLowerCase() === String(email).trim().toLowerCase());
  if (!u || (u.role !== "admin" && u.role !== "member")) return undefined;
  const secret = u.totpOnAt && u.totpSecret && !u.totpSecret.startsWith("s1.") ? u.totpSecret : TEST_TOTP;
  await db.user.update({ where: { id: u.id }, data: { totpSecret: secret, totpOnAt: u.totpOnAt ?? new Date(), totpLastStep: null } });
  return codeAt(secret, stepNow());
}

export async function run(name, body) {
  const db = createPrismaClient();
  const pw = crypto.randomBytes(12).toString("hex");
  const users = [
    { email: "test-freelancer@example.test", role: "freelancer", perms: null, team: [1] },
    { email: "test-client@example.test", role: "client", perms: null, team: [] },
    { email: "test-member@example.test", role: "member", perms: JSON.stringify({ modules: ["productions", "recruitment"], allProductions: false }), team: [] }, // recruitment: every staff login had it (15 Dec 2026)
    { email: "test-admin@example.test", role: "admin", perms: null, team: [] },
  ];
  const results = [];
  // The phone app's sign-in (two-step, 13 Dec 2026): a test that doesn't say otherwise gets the staff
  // login's authenticator code added, as a real phone's person would type it
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (typeof url === "string" && url.endsWith("/api/app/v1/auth/verify") && init?.method === "POST" && typeof init.body === "string") {
      try {
        const b = JSON.parse(init.body);
        if (b && typeof b === "object" && !("appCode" in b) && b.email) {
          const c = await testTotp(db, b.email);
          if (c) init = { ...init, body: JSON.stringify({ ...b, appCode: c }) };
        }
      } catch { /* not JSON: as it is */ }
    }
    return realFetch(url, init);
  };
  const login = async email => {
    const jar = new Map();
    const keep = res => { for (const c of res.headers.getSetCookie()) { const [kv] = c.split(";"); const [k, ...v] = kv.split("="); jar.set(k, v.join("=")); } };
    const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    // Two-step sign-in (13 Dec 2026): a throwaway staff login gets a test authenticator secret, and the
    // code is worked out here (each sign-in may reuse the moment's code, so the last one used is cleared)
    const code = await testTotp(db, email);
    let r = await fetch(`${BASE}/api/auth/csrf`); keep(r);
    const { csrfToken } = await r.json();
    r = await fetch(`${BASE}/api/auth/callback/credentials`, {
      method: "POST", redirect: "manual",
      headers: { "Content-Type": "application/x-www-form-urlencoded", cookie: cookie() },
      body: new URLSearchParams({ csrfToken, email, password: pw, callbackUrl: BASE, ...(code ? { code } : {}) }),
    });
    keep(r);
    const fn = (path, init = {}) => fetch(BASE + path, { ...init, redirect: "manual", headers: { ...(init.headers || {}), cookie: cookie(), "Content-Type": "application/json" } });
    Object.defineProperty(fn, "cookie", { get: cookie });
    return fn;
  };
  const anon = (path, init = {}) => fetch(BASE + path, { ...init, redirect: "manual" });
  const check = async (who, label, p, expect) => {
    const r = await p;
    results.push(`${r.status === expect ? "PASS" : "FAIL"}  ${who.padEnd(10)} ${label.padEnd(44)} got ${r.status} want ${expect}`);
  };
  try {
    const passwordHash = await hash(pw, 10);
    for (const u of users) {
      const row = await db.user.upsert({ where: { email: u.email }, update: { passwordHash, role: u.role, permissions: u.perms }, create: { email: u.email, name: u.email.split("@")[0], role: u.role, permissions: u.perms, passwordHash } });
      u.id = row.id;
      for (const pid of u.team) await db.productionTeam.upsert({ where: { productionId_userId: { productionId: pid, userId: row.id } }, create: { productionId: pid, userId: row.id }, update: {} });
    }
    await body({ db, users, login, anon, check, results });
  } catch (err) {
    results.push(`FAIL  ${name} crashed: ${err?.message ?? err}`);
  } finally {
    globalThis.fetch = realFetch;
    // Draft sales invoices made by flagging a test's hires (12 Dec 2026): once the hire and its flag are
    // gone, the unused draft goes too
    await db.companyInvoice.deleteMany({ where: { type: "sales", status: "draft", number: null, sentAt: null, financeFlag: { is: null }, history: { some: { action: "created", detail: { startsWith: "Draft made from" } } } } }).catch(() => {});
    const ids = users.map(u => u.id).filter(Boolean);
    await db.notification.deleteMany({ where: { userId: { in: ids } } });
    await db.productionTeam.deleteMany({ where: { userId: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
    await db.$disconnect();
  }
  return results;
}
