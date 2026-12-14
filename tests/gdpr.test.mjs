import { run } from "./lib.mjs";
import { forExport, sameEmail, withoutEmail, cleanEmail } from "../lib/gdprCore.ts";

// GDPR (14 Dec 2026): find, download and erase one person's data
export default () => run("gdpr", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  ok(sameEmail("Jo@Example.test, other@example.test", "jo@example.test") && withoutEmail("Jo@Example.test, other@example.test", "jo@example.test") === "other@example.test", "a shared address field: theirs matches and is taken out on its own");
  const ex = forExport({ name: "x", passwordHash: "h", totpSecret: "s", insuranceData: "base64", at: new Date("2026-01-01") });
  ok(!("passwordHash" in ex) && !("totpSecret" in ex) && ex.insuranceData.startsWith("(a file") && ex.at === "2026-01-01T00:00:00.000Z", "downloads leave out secrets and file contents");
  ok(cleanEmail(" A@B.test ") === "a@b.test" && cleanEmail("nope") === null, "emails are tidied and checked");
  const tag = Date.now().toString(36).slice(-5);
  const email = `zz-gdpr-${tag}@example.test`;
  const made = {};
  try {
    made.user = await db.user.create({ data: { name: `ZZ Gdpr Person ${tag}`, email, passwordHash: "x", role: "freelancer", mobile: "07700900123" } });
    made.crew = await db.crew.create({ data: { name: `ZZ Gdpr Person ${tag}`, email: email.toUpperCase(), phone: "07700900123", discipline: "LX", userId: made.user.id } });
    made.client = await db.client.create({ data: { name: `ZZ Gdpr Client ${tag}`, type: "other" } });
    made.c1 = await db.contact.create({ data: { clientId: made.client.id, name: "ZZ Only them", email } });
    made.c2 = await db.contact.create({ data: { clientId: made.client.id, name: "ZZ Shared", email: `${email}, keep-${tag}@example.test` } });
    made.signup = await db.crewSignup.create({ data: { name: "ZZ Signup", email, discipline: "LX", token: `zz-gdpr-${tag}` } });
    const a = await login(admin.email), m = await login(member.email);
    ok((await m(`/api/admin/gdpr?email=${email}`)).status === 403, "admins only");
    const look = await (await a(`/api/admin/gdpr?email=${encodeURIComponent(email)}`)).json();
    const labels = Object.fromEntries((look.found ?? []).map(f => [f.label, f.count]));
    ok(labels["Hub login"] === 1 && labels["Crew or freelancer record"] === 1 && labels["Client contact"] === 2 && labels["Crew sign-up form"] === 1, "finds their login, crew record, contacts (any case, shared fields too) and forms");
    const dl = await a("/api/admin/gdpr", { method: "POST", body: JSON.stringify({ email, action: "export" }) });
    const text = await dl.text();
    ok(dl.ok && /attachment/.test(dl.headers.get("content-disposition") ?? "") && text.includes("07700900123") && !text.includes("passwordHash"), "the download has their details and no secrets");
    ok((await a("/api/admin/gdpr", { method: "POST", body: JSON.stringify({ email, action: "erase" }) })).status === 400, "erasing needs ERASE typed");
    ok((await a("/api/admin/gdpr", { method: "POST", body: JSON.stringify({ email: admin.email, action: "erase", confirm: "ERASE" }) })).status === 409, "nobody erases themselves");
    const er = await a("/api/admin/gdpr", { method: "POST", body: JSON.stringify({ email, action: "erase", confirm: "ERASE" }) });
    ok(er.ok, "erase runs");
    const u = await db.user.findUnique({ where: { id: made.user.id } });
    ok(u.name === "Removed person" && u.email !== email && !u.mobile && u.deactivatedAt, "their login becomes Removed person and can't sign in");
    const c = await db.crew.findUnique({ where: { id: made.crew.id } });
    ok(c.name === "Removed person" && !c.email && !c.phone, "their crew record is kept, without their details");
    ok(!(await db.contact.findUnique({ where: { id: made.c1.id } })) && (await db.contact.findUnique({ where: { id: made.c2.id } })).email === `keep-${tag}@example.test`, "their contact goes; a shared one keeps the other address");
    ok(!(await db.crewSignup.findUnique({ where: { id: made.signup.id } })), "their sign-up form is deleted");
    const log = await db.auditEntry.findFirst({ where: { area: "privacy", action: "erased" }, orderBy: { id: "desc" } });
    ok(log && !JSON.stringify(log).includes(email) && !JSON.stringify(log).includes("Gdpr Person"), "the audit log records it without their email or name");
    const again = await (await a(`/api/admin/gdpr?email=${encodeURIComponent(email)}`)).json();
    ok(again.found.length === 0, "afterwards nothing is matched to them");
  } catch (e) { ok(false, `threw: ${e instanceof Error ? e.stack : e}`); }
  finally {
    await db.auditEntry.deleteMany({ where: { area: "privacy", at: { gte: new Date(Date.now() - 600_000) } } }).catch(() => {});
    if (made.signup) await db.crewSignup.deleteMany({ where: { id: made.signup.id } }).catch(() => {});
    if (made.client) await db.client.delete({ where: { id: made.client.id } }).catch(() => {});
    if (made.crew) await db.crew.delete({ where: { id: made.crew.id } }).catch(() => {});
    if (made.user) await db.user.delete({ where: { id: made.user.id } }).catch(() => {});
  }
});
