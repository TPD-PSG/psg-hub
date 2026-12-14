import { run, BASE } from "./lib.mjs";

// Audit log and sign-in activity (14 Dec 2026, roadmap quick wins)
export default () => run("audit-log", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, member, admin] = users;
  const made = { prod: null, entity: null, start: new Date(Date.now() - 1000) };
  const since = () => ({ at: { gte: made.start } });
  try {
    // Sign-ins: a good one and a wrong password are both kept
    const a = await login(admin.email);
    const r0 = await fetch(`${BASE}/api/auth/csrf`); const jar = [...new Map(r0.headers.getSetCookie().map(c => { const kv = c.split(";")[0]; const i = kv.indexOf("="); return [kv.slice(0, i), kv]; })).values()].join("; ");
    const { csrfToken } = await r0.json();
    await fetch(`${BASE}/api/auth/callback/credentials`, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded", cookie: jar, "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0 Safari/537.36" }, body: new URLSearchParams({ csrfToken, email: member.email, password: "not-the-password", callbackUrl: BASE }) });
    const m = await login(member.email);
    const good = await db.userSignIn.findFirst({ where: { userId: admin.id, ok: true, ...since() } });
    ok(!!good && good.kind === "web", "a website sign-in is recorded");
    const bad = await db.userSignIn.findFirst({ where: { userId: member.id, ok: false, ...since() } });
    ok(bad?.why === "wrong password" && bad.device === "Chrome on Mac", "a wrong password is recorded, with the browser in words");

    // My profile: your own sign-ins and phones, nobody else's
    const mine = await (await m("/api/users/me/sign-ins")).json();
    ok(Array.isArray(mine.signIns) && mine.signIns.some(s => !s.ok) && mine.signIns.every(s => !("userId" in s)), "My profile lists your sign-ins, wrong tries included");
    ok(Array.isArray(mine.phones), "…and your phones");
    const phone = await db.appDevice.create({ data: { userId: admin.id, tokenHash: `audit-test-${Date.now()}`, app: "psg", name: "ZZ test phone" } });
    ok((await m(`/api/users/me/phones/${phone.id}`, { method: "DELETE" })).status === 404, "you can't sign out someone else's phone");
    ok((await a(`/api/users/me/phones/${phone.id}`, { method: "DELETE" })).ok && !!(await db.appDevice.findUnique({ where: { id: phone.id } }))?.revokedAt, "you can sign out your own");
    await db.appDevice.delete({ where: { id: phone.id } }).catch(() => {});

    // Changes to logins and permissions
    const put = await a(`/api/users/${member.id}`, { method: "PUT", body: JSON.stringify({ name: "test-member", email: member.email, role: "member", permissions: { modules: ["productions", "finance"], allProductions: true } }) });
    const perm = await db.auditEntry.findFirst({ where: { area: "users", targetId: member.id, ...since() }, orderBy: { id: "desc" } });
    ok(put.ok && perm?.action === "permissions changed" && /areas added: finance/.test(perm.detail ?? "") && /all productions/.test(perm.detail ?? "") && perm.byId === admin.id, "a permission change is logged in words, with who did it");
    await a(`/api/users/${member.id}`, { method: "PUT", body: JSON.stringify({ name: "test-member", email: member.email, role: "member", permissions: { modules: ["productions"], allProductions: false } }) });
    const n = await db.auditEntry.count({ where: { area: "users", targetId: member.id, ...since() } });
    await a(`/api/users/${member.id}`, { method: "PUT", body: JSON.stringify({ name: "test-member", email: member.email, role: "member", permissions: { modules: ["productions"], allProductions: false } }) });
    ok((await db.auditEntry.count({ where: { area: "users", targetId: member.id, ...since() } })) === n, "saving with nothing changed adds no entry");
    await a(`/api/users/${client.id}`, { method: "PATCH", body: JSON.stringify({ deactivated: true }) });
    await a(`/api/users/${client.id}`, { method: "PATCH", body: JSON.stringify({ deactivated: false }) });
    ok((await db.auditEntry.count({ where: { targetId: client.id, action: { in: ["deactivated", "reactivated"] }, ...since() } })) === 2, "deactivating and reactivating are logged");

    // Companies
    const e = await (await a("/api/entities", { method: "POST", body: JSON.stringify({ name: "ZZ Audit test company" }) })).json();
    made.entity = e.id;
    await a(`/api/entities/${e.id}`, { method: "PUT", body: JSON.stringify({ name: "ZZ Audit test company", shortName: "ZZA" }) });
    await a(`/api/entities/${e.id}`, { method: "DELETE" });
    const co = await db.auditEntry.findMany({ where: { area: "companies", targetId: e.id, ...since() }, orderBy: { id: "asc" } });
    ok(co.map(x => x.action).join() === "company added,company changed,company deleted" && /short name blank → ZZA/.test(co[1]?.detail ?? ""), "companies added, changed and deleted are logged");

    // Productions and their budget lines
    const p = await (await a("/api/productions", { method: "POST", body: JSON.stringify({ name: "ZZ Audit test show" }) })).json();
    made.prod = p.id;
    await a(`/api/productions/${p.id}`, { method: "PUT", body: JSON.stringify({ name: "ZZ Audit test show", type: "Play", status: "planning", internalStatus: "confirmed", startDate: "2027-03-01" }) });
    const pc = await db.auditEntry.findFirst({ where: { area: "productions", targetId: p.id, ...since() } });
    ok(pc?.action === "production changed" && /pencil\/confirmed pencil → confirmed/.test(pc.detail ?? "") && /start blank → 2027-03-01/.test(pc.detail ?? ""), "production changes are logged in words");
    const line = await (await a(`/api/productions/${p.id}/budget`, { method: "POST", body: JSON.stringify({ department: "Lighting", description: "Hire", budgeted: 1000 }) })).json();
    await a(`/api/budget-lines/${line.id}`, { method: "PUT", body: JSON.stringify({ department: "Lighting", description: "Hire", budgeted: 1500 }) });
    await a(`/api/budget-lines/${line.id}`, { method: "DELETE" });
    const b = await db.auditEntry.findMany({ where: { area: "budget", productionId: p.id, ...since() }, orderBy: { id: "asc" } });
    ok(b.map(x => x.action).join() === "budget line added,budget line changed,budget line deleted", "budget lines added, changed and deleted are logged");
    ok(/budget £1,000 → £1,500/.test(b[1]?.detail ?? "") && /ZZ Audit test show/.test(b[1]?.label ?? ""), "…with the amounts and the show");
    await a(`/api/productions/${p.id}`, { method: "PATCH", body: JSON.stringify({ archived: true }) });
    ok(!!(await db.auditEntry.findFirst({ where: { action: "production archived", targetId: p.id } })), "archiving a production is logged");

    // Admin › Audit log
    const view = await (await a("/api/admin/audit?area=budget")).json();
    ok(Array.isArray(view.rows) && view.rows.length > 0 && view.rows.every(x => x.area === "budget"), "admins can read the log, by area");
    const found = await (await a(`/api/admin/audit?q=${encodeURIComponent("ZZ Audit test show")}`)).json();
    ok(found.rows?.length >= 4, "…and search it");
    const si = await (await a(`/api/admin/audit?view=sign-ins&failed=1&person=${member.id}`)).json();
    ok(si.rows?.length >= 1 && si.rows.every(x => !x.ok && x.who), "…and see wrong sign-in tries by person");
    ok((await m("/api/admin/audit")).status === 403, "staff who aren't admins can't");

    // Sign out everywhere
    const before = (await db.user.findUnique({ where: { id: member.id } })).sessionsFrom;
    const out = await m("/api/users/me/sign-out-everywhere", { method: "POST" });
    const after = (await db.user.findUnique({ where: { id: member.id } })).sessionsFrom;
    ok(out.ok && after && (!before || after > before), "Sign out everywhere ends every sign-in");
    ok(!!(await db.auditEntry.findFirst({ where: { action: "signed out everywhere", targetId: member.id, ...since() } })), "…and is logged");
  } catch (err) {
    ok(false, `threw: ${err instanceof Error ? err.stack : err}`);
  } finally {
    if (made.prod) await db.production.delete({ where: { id: made.prod } }).catch(() => {});
    if (made.entity) await db.entity.delete({ where: { id: made.entity } }).catch(() => {});
    await db.auditEntry.deleteMany({ where: { at: { gte: made.start }, OR: [{ label: { contains: "ZZ Audit" } }, { targetId: { in: users.map(u => u.id) }, area: "users" }] } }).catch(() => {});
    await db.userSignIn.deleteMany({ where: { userId: { in: users.map(u => u.id) }, at: { gte: made.start } } }).catch(() => {});
  }
});
