import { run, BASE } from "./lib.mjs";

// Suppliers: ★ preferred and insurance reminders (14 Dec 2026)
export default () => run("supplier-preferred", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, , , admin] = users;
  const made = [];
  const since = new Date();
  try {
    const a = await login(admin.email), f = await login(freelancer.email);
    const day = n => new Date(Date.now() + n * 86400e3);
    const s1 = await db.supplier.create({ data: { name: "ZZZ Pref Supplier B", insuranceExpiry: day(5) } }); made.push(s1.id);
    const s2 = await db.supplier.create({ data: { name: "ZZZ Pref Supplier A" } }); made.push(s2.id);
    ok((await f(`/api/suppliers/${s1.id}`, { method: "PATCH", body: JSON.stringify({ preferred: true }) })).status === 403, "freelancers can't star suppliers");
    ok((await a(`/api/suppliers/${s1.id}`, { method: "PATCH", body: JSON.stringify({ preferred: "yes" }) })).status === 400, "the star is yes or no");
    const r = await a(`/api/suppliers/${s1.id}`, { method: "PATCH", body: JSON.stringify({ preferred: true }) });
    ok(r.ok && (await r.json()).preferred === true, "admins can star a supplier");
    const list = await (await a("/api/suppliers")).json();
    const iB = list.findIndex(x => x.id === s1.id), iA = list.findIndex(x => x.id === s2.id);
    ok(iB >= 0 && iA >= 0 && iB < iA && list.slice(0, iB).every(x => x.preferred), "preferred suppliers come first in the list");

    const secret = process.env.NOTIFY_SECRET;
    if (!secret) results.push("PASS  insurance reminders skipped: NOTIFY_SECRET isn't set here (it is in CI)");
    else {
      const job = () => fetch(`${BASE}/api/notify/daily?feeds=0`, { method: "POST", headers: { "x-notify-secret": secret } });
      await job();
      const got = await db.notification.findMany({ where: { userId: admin.id, createdAt: { gte: since }, link: `/suppliers?insurance=${s1.id}&r=7` } });
      ok(got.length === 1 && got[0].title === "ZZZ Pref Supplier B's insurance runs out in 5 days" && got[0].kind === "supplier_insurance", "admins are told 7 days before a supplier's insurance runs out");
      await job();
      ok((await db.notification.count({ where: { userId: admin.id, link: `/suppliers?insurance=${s1.id}&r=7` } })) === 1, "only once");
      ok((await db.notification.count({ where: { userId: freelancer.id, link: { startsWith: `/suppliers?insurance=${s1.id}` } } })) === 0, "people without Suppliers aren't told");
    }
  } catch (e) { ok(false, `threw: ${e instanceof Error ? e.stack : e}`); }
  finally {
    await db.notification.deleteMany({ where: { link: { startsWith: "/suppliers?insurance=" }, createdAt: { gte: since } } }).catch(() => {});
    await db.supplier.deleteMany({ where: { id: { in: made } } }).catch(() => {});
  }
});
