import { run, BASE } from "./lib.mjs";

// Finance permissions (6 Dec 2026, item 10). Finance members can change issued sales invoices and
// handle everyone's expense claims; a "view only" Finance level sees everything and changes nothing;
// people without Finance can't open the page. Made-up names only.
export default () => run("finance-permissions", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const tag = `Fp${Date.now().toString(36)}`;
  const json = r => r.json().catch(() => ({}));
  const send = (who, path, method, body) => who(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const orig = (await db.user.findUnique({ where: { id: member.id }, select: { permissions: true } })).permissions;
  const setPerms = p => db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify(p) } });
  const made = { expenseIds: [] };
  try {
    const a = await login(admin.email);
    const inv = await db.companyInvoice.create({ data: { type: "sales", party: `${tag} Lyric Ltd`, description: "Crew", number: `${tag}-1`, status: "sent", netAmount: 100, vatAmount: 20, issueDate: new Date() } });
    const exp = await db.productionExpense.create({ data: { description: `${tag} taxi`, netAmount: 12, submittedByUserId: admin.id, status: "pending" } });
    made.expenseIds.push(exp.id);

    // ── A full Finance member ─────────────────────────────────────────────
    await setPerms({ modules: ["productions", "finance"], allProductions: false });
    let m = await login(member.email);
    let r = await send(m, `/api/invoices/${inv.id}`, "PUT", { notes: "changed by Finance" });
    ok(r.status === 200, "a Finance member can now change an issued sales invoice");
    ok((await json(await a(`/api/invoices/${inv.id}`))).history?.some(h => h.action === "edited"), "and it's in the invoice's history");
    let list = await json(await m("/api/expenses"));
    ok(Array.isArray(list) && list.some(e => e.id === exp.id), "Finance members see everyone's expense claims");
    // Approval limits (round 5 audit): within their limit
    const limitsBefore = await db.setting.findUnique({ where: { key: "finance.approvalLimits" } });
    r = await send(m, `/api/expenses/${exp.id}`, "PUT", { status: "approved", description: `${tag} taxi` });
    ok(r.status === 403, "with no approval limit set, they can't approve a claim");
    await db.setting.upsert({ where: { key: "finance.approvalLimits" }, create: { key: "finance.approvalLimits", value: JSON.stringify({ [member.id]: 100 }) }, update: { value: JSON.stringify({ [member.id]: 100 }) } });
    r = await send(m, `/api/expenses/${exp.id}`, "PUT", { status: "approved", description: `${tag} taxi` });
    if (limitsBefore) await db.setting.update({ where: { key: "finance.approvalLimits" }, data: { value: limitsBefore.value } }); else await db.setting.delete({ where: { key: "finance.approvalLimits" } });
    ok(r.status === 200 && (await json(r)).status === "approved", "and within their limit can approve someone else's claim");
    ok((await m(`/api/expenses/${exp.id}/documents`)).status === 200, "and see its receipts");
    const own = await json(await send(m, "/api/expenses", "POST", { description: `${tag} own`, netAmount: 5 }));
    made.expenseIds.push(own.id);

    // ── View only ─────────────────────────────────────────────────────────
    await setPerms({ modules: ["productions", "finance"], allProductions: false, financeViewOnly: true });
    const v = await login(member.email);
    ok((await v("/api/invoices/search?type=sales")).status === 200 && (await v("/api/finance/aged?side=debtors")).status === 200 && (await v(`/api/invoices/${inv.id}`)).status === 200, "view only: sees the lists, aged debtors and an invoice");
    ok((await v("/api/invoices/export?type=sales")).status === 200, "view only: can download");
    r = await send(v, "/api/invoices", "POST", { type: "purchase", party: `${tag} Lamps`, description: "x", netAmount: 1 });
    const err = (await json(r)).error ?? "";
    ok(r.status === 403 && /view.only/i.test(err), `view only: can't add an invoice, and is told why (${err})`);
    ok((await send(v, `/api/invoices/${inv.id}`, "PUT", { notes: "x" })).status === 403, "or change one");
    ok((await send(v, `/api/invoices/${inv.id}/payments`, "POST", { amount: 1 })).status === 403, "or record a payment");
    ok((await send(v, `/api/invoices/${inv.id}/void`, "POST", { reason: "test" })).status === 403, "or void one");
    ok((await send(v, "/api/finance/sage", "POST", {})).status === 403, "or export to Sage");
    ok((await send(v, "/api/invoice-todos", "POST", { client: "x", description: "y" })).status === 403, "or add a to-do");
    ok((await send(v, "/api/finance/invoice-settings", "PUT", { prefix: "X" })).status === 403, "or change invoice settings");
    list = await json(await v("/api/expenses"));
    ok(Array.isArray(list) && list.some(e => e.id === exp.id), "view only: sees everyone's expense claims");
    ok((await send(v, `/api/expenses/${exp.id}`, "PUT", { status: "paid", description: `${tag} taxi` })).status === 403, "but can't mark someone else's paid");
    const mine = await json(await send(v, "/api/expenses", "POST", { description: `${tag} mine`, netAmount: 7 }));
    made.expenseIds.push(mine.id);
    ok(mine.id && mine.status === "pending", "view only: can still put in their own claim");
    r = await send(v, `/api/expenses/${mine.id}`, "PUT", { status: "approved", description: `${tag} mine` });
    ok(r.status === 200 && (await json(r)).status === "pending", "but can't approve their own");
    const p = await db.companyInvoice.create({ data: { type: "purchase", party: `${tag} Lamps`, description: "Gel", netAmount: 10, status: "received", approval: "queried" } });
    ok((await send(v, `/api/invoice-approvals/${p.id}`, "POST", { action: "again", note: "x" })).status === 403, "view only: can't send a queried invoice back for approval");
    const page = await fetch(`${BASE}/finance?tab=sales`, { headers: { cookie: v.cookie }, redirect: "manual" });
    const html = page.status === 200 ? await page.text() : "";
    ok(page.status === 200, "view only: the Finance page opens");
    ok(/view-only access to Finance/.test(html) && !/\+ (<!-- -->)?Sales Invoice/.test(html), "and says it's view only, with no button to add an invoice");
    const full = await fetch(`${BASE}/finance?tab=sales`, { headers: { cookie: a.cookie } }).then(x => x.text()); // Finance opens on Summary (13 Dec 2026)
    ok(!/view-only access to Finance/.test(full) && /\+ (<!-- -->)?Sales Invoice/.test(full), "full Finance sees no such note, and the add button");

    // ── Without Finance ───────────────────────────────────────────────────
    await setPerms({ modules: ["productions"], allProductions: false });
    const n = await login(member.email);
    r = await fetch(`${BASE}/finance`, { headers: { cookie: n.cookie }, redirect: "manual" });
    ok([307, 308].includes(r.status) && !/\/finance/.test(new URL(r.headers.get("location") ?? "/", BASE).pathname), `without Finance, the Finance page sends you home (${r.status})`);
    ok((await n("/api/invoices/search?type=sales")).status === 403, "and its data is refused");
  } finally {
    await db.companyInvoice.deleteMany({ where: { party: { contains: tag } } });
    for (const id of made.expenseIds) if (id) await db.productionExpense.delete({ where: { id } }).catch(() => null);
    await db.user.update({ where: { id: member.id }, data: { permissions: orig } }).catch(() => {});
  }
});
