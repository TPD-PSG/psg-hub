import { run } from "./lib.mjs";

// Round 5 audit, step 2 part 2 (13 Dec 2026): company limits across Finance (Toby: all of Finance
// follows them), PSG-only areas closed at the door to client and freelancer logins, longer passwords.
export default () => run("finance-company-limits", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, client, member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const made = { inv: [], ent: [] };
  const permsBefore = (await db.user.findUnique({ where: { id: member.id }, select: { permissions: true } })).permissions;
  try {
    const [a, b] = await Promise.all(["ZZ Example Limits A", "ZZ Example Limits B"].map(name => db.entity.create({ data: { name, shortName: name.slice(-1) + "L" } })));
    made.ent.push(a.id, b.id);
    for (const e of [a, b]) {
      const i = await db.companyInvoice.create({ data: { type: "sales", party: `ZZ Example Client ${e.shortName}`, description: "zz limits", netAmount: 100, status: "sent", entityId: e.id, issueDate: new Date(), dueDate: new Date() } });
      made.inv.push(i.id);
    }
    const [invA, invB] = made.inv;
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions", "finance"], allProductions: false, entityIds: [a.id] }) } });
    const m = await login(member.email);
    let r = await m("/api/invoices/search?type=sales&q=zz%20limits");
    const ids = ((await json(r)).items ?? []).map(i => i.id);
    ok(r.status === 200 && ids.includes(invA) && !ids.includes(invB), "a Finance member limited to one company only finds its invoices");
    ok((await m(`/api/invoices/${invB}`)).status === 403 && (await m(`/api/invoices/${invB}/pdf`)).status === 403, "another company's invoice (and its PDF) is refused");
    ok((await m(`/api/invoices/${invA}`)).status === 200, "their own company's opens");
    ok((await m("/api/finance/bank")).status === 403 && (await m("/api/finance/vat")).status === 403 && (await m("/api/finance/sage")).status === 403, "pages covering every company (bank, VAT, Sage) are closed to them");
    r = await m("/api/finance/money-owed");
    ok(r.status === 200, "money owed shows their one company");
    ok((await m(`/api/finance/money-owed?entity=${b.id}`)).status === 403 && (await m("/api/finance/aged?entity=none")).status === 403, "but not another company's, or records with none");
    const all = await (await m("/api/invoices")).json();
    ok(Array.isArray(all) && all.every(i => i.entityId === a.id), "the full invoice list is only their company's");
    r = await m("/api/invoices", { method: "POST", body: JSON.stringify({ type: "sales", party: "ZZ Example X", description: "zz limits", netAmount: 1, entityId: b.id }) });
    ok(r.status === 403, "they can't add an invoice for another company");
    const ad = await login(admin.email);
    ok((await ad(`/api/invoices/${invB}`)).status === 200 && (await ad("/api/finance/vat")).status === 200, "admins are never limited");

    // ── PSG-only areas at the door ─────────────────────────────────────────
    const f = await login(freelancer.email), c = await login(client.email);
    ok((await f("/api/tenders")).status === 403 && (await f("/api/recruitment/settings")).status === 403 && (await c("/api/bd")).status === 403, "client and freelancer logins are refused PSG-only areas at the door");
    ok((await f("/api/notifications")).status !== 403, "areas they use still work");

    // ── Longer passwords ────────────────────────────────────────────────────
    r = await m("/api/users/me/password", { method: "PUT", body: JSON.stringify({ currentPassword: "x", newPassword: "short-pw1" }) });
    ok(r.status === 400 && /10 characters/.test((await json(r)).error ?? ""), "new passwords need 10 characters");
  } finally {
    await db.user.update({ where: { id: member.id }, data: { permissions: permsBefore } });
    if (made.inv.length) await db.companyInvoice.deleteMany({ where: { id: { in: made.inv } } });
    await db.companyInvoice.deleteMany({ where: { description: "zz limits" } });
    if (made.ent.length) await db.entity.deleteMany({ where: { id: { in: made.ent } } });
  }
});
