import { run } from "./lib.mjs";

// Sage nominal codes (7 Dec 2026): the list (PSG's Sage 50 list), each expense category's default code, codes on
// expenses, purchase invoices (the supplier's default) and sales invoice lines, and the Sage export using them:
// a paid expense goes as a bank payment (BP) to its code, one with no code is held back.
export default () => run("nominal-codes", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const a = await login(admin.email), f = await login(free.email), m = await login(member.email);
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: JSON.stringify(body ?? {}) });
  const made = { exp: [], ci: [], supplier: [], client: [], sage: [] };
  const oldCats = await db.setting.findMany({ where: { key: { startsWith: "nominal.category." } } });
  const had = new Set((await db.nominalCode.findMany({ where: { book: "psg" }, select: { code: true } })).map(n => n.code));
  const oldOther = await db.nominalCode.findUnique({ where: { book_code: { book: "psg", code: "6900" } } });
  try {
    // ── The plain rules ──────────────────────────────────────────────────────
    const N = await import("../lib/nominalCore.ts");
    const S = await import("../lib/sageCore.ts");
    ok(N.PSG_NOMINALS.length > 150 && N.PSG_NOMINALS.every(n => /^\d{4}$/.test(n.code) && n.name), "PSG's Sage list is all there, codes and names");
    ok(Object.values(N.CATEGORY_NOMINAL_DEFAULTS).every(c => N.PSG_NOMINALS.some(n => n.code === c)) && N.CATEGORY_NOMINAL_DEFAULTS.travel === "7400" && N.CATEGORY_NOMINAL_DEFAULTS.accommodation === "7402", "every category's default is a real code (travel 7400, hotels 7402)");
    ok(N.readNominal(" 7400 ") === "7400" && N.readNominal("") === null && "error" in N.readNominal("74"), "a code from a form is 4 to 8 numbers, blank is none");
    ok(N.isPostable("7400") && N.isPostable("4004") && !N.isPostable("1200") && !N.isPostable("9999"), "only income and cost codes are offered");
    const D = S.SAGE_DEFAULTS;
    let rows = S.invoiceRows({ type: "sales", kind: "invoice", account: "AB", date: "2026-12-01", reference: "1", details: "x", net: 300, vat: 60,
      lines: [{ quantity: 1, unitPrice: 100, vatRate: 20, nominalCode: "4004" }, { quantity: 1, unitPrice: 200, vatRate: 20, nominalCode: "4051" }] }, D);
    ok(rows.length === 2 && rows.some(r => r.nominal === "4004" && r.net === 100) && rows.some(r => r.nominal === "4051" && r.net === 200) && Math.round((rows[0].tax + rows[1].tax) * 100) === 6000, "lines on two codes make two rows, VAT adding up exactly");
    rows = S.invoiceRows({ type: "sales", kind: "invoice", account: "AB", date: "2026-12-01", reference: "1", details: "x", net: 100, vat: 20, nominal: "4008", lines: [{ quantity: 1, unitPrice: 100, vatRate: 20 }] }, D);
    ok(rows.length === 1 && rows[0].nominal === "4008", "a line with no code takes the invoice's");
    rows = S.invoiceRows({ type: "purchase", kind: "invoice", account: "AB", date: "2026-12-01", reference: "1", details: "x", net: 50, vat: 10 }, D);
    ok(rows[0].nominal === "5000", "no code anywhere: the Sage settings' default, as before");
    const bp = S.expenseRow({ id: 7, date: "2026-12-02", details: "Taxi", net: 20, vat: 4, nominal: "7400" }, D);
    ok(bp.type === "BP" && bp.account === "1200" && bp.nominal === "7400" && bp.taxCode === "T1" && bp.tax === 4 && bp.reference === "EXP7", "a paid expense is a bank payment from the bank to its code");

    // ── The list and access ──────────────────────────────────────────────────
    let r = await a("/api/finance/nominal-codes");
    let d = await json(r);
    ok(r.status === 200 && d.codes.some(n => n.code === "7400" && n.name === "Travelling") && d.categories.travel === "7400", "the list starts as PSG's Sage list, with the category defaults");
    ok((await send(m, "/api/finance/nominal-codes", "PUT", { categories: { travel: "7401" } })).status === 403 && (await send(f, "/api/finance/nominal-codes", "PUT", { codes: [{ code: "7999", name: "x" }] })).status === 403, "only Finance changes the list");
    ok((await send(a, "/api/finance/nominal-codes", "PUT", { codes: [{ code: "79", name: "x" }] })).status === 400 && (await send(a, "/api/finance/nominal-codes", "PUT", { codes: [{ code: "7998" }] })).status === 400, "a new code needs 4+ numbers and a name");
    r = await send(a, "/api/finance/nominal-codes", "PUT", { codes: [{ code: "7998", name: "NC Test Code" }] });
    ok(r.status === 200 && (await json(r)).codes.some(n => n.code === "7998"), "Finance can add a code");
    ok((await send(a, "/api/finance/nominal-codes", "PUT", { categories: { nonsense: "7400" } })).status === 400 && (await send(a, "/api/finance/nominal-codes", "PUT", { categories: { travel: "1234" } })).status === 400, "a category default has to be a category and a code on the list");
    ok((await send(a, "/api/finance/nominal-codes", "PUT", { categories: { catering: "7998" } })).status === 200, "and can change a category's default");

    // ── Expenses ─────────────────────────────────────────────────────────────
    const mkExp = async body => { const res = await send(a, "/api/expenses", "POST", { description: "NC test expense", netAmount: 20, vatAmount: 4, date: "2026-12-02", ...body }); const j = await json(res); if (j.id) made.exp.push(j.id); return { res, j }; };
    let e = await mkExp({ category: "travel" });
    ok(e.res.status === 200 && e.j.nominalCode === "7400", "a new expense takes its category's code");
    const eCat = await mkExp({ category: "catering" });
    ok(eCat.j.nominalCode === "7998", "using Finance's default where they've changed it");
    const ePick = await mkExp({ category: "travel", nominalCode: "7401" });
    ok(ePick.j.nominalCode === "7401", "or the code the person picked");
    ok((await mkExp({ nominalCode: "1234" })).res.status === 400 && (await mkExp({ nominalCode: "abc" })).res.status === 400, "a code not on the list, or not a code, is refused");
    r = await send(a, `/api/expenses/${e.j.id}`, "PUT", { category: "accommodation" });
    ok((await json(r)).nominalCode === "7402", "changing the category moves a default code to the new category's");
    r = await send(a, `/api/expenses/${ePick.j.id}`, "PUT", { category: "marketing" });
    ok((await json(r)).nominalCode === "7401", "but a code someone picked stays");
    r = await send(a, `/api/expenses/${ePick.j.id}`, "PUT", { nominalCode: "" });
    ok((await json(r)).nominalCode === "6201", "clearing it goes back to the category's code");

    // A hidden code: not for new picks, but kept where it's already used
    r = await send(a, "/api/finance/nominal-codes", "PUT", { codes: [{ code: "7998", active: false }] });
    ok(r.status === 200 && (await json(r)).codes.some(n => n.code === "7998" && n.active === false), "Finance can hide a code");
    ok((await mkExp({ nominalCode: "7998" })).res.status === 400, "a hidden code can't be picked");
    ok((await send(a, `/api/expenses/${eCat.j.id}`, "PUT", { nominalCode: "7998", description: "NC test expense (edited)" })).status === 200, "but an expense already on it can still be saved");
    ok(!(await json(await a("/api/finance/nominal-codes"))).codes.some(n => n.code === "7998") && (await json(await a("/api/finance/nominal-codes?all=1"))).codes.some(n => n.code === "7998" && n.active === false), "the pickers don't offer it; the settings list still shows it");

    // ── Suppliers and invoices ───────────────────────────────────────────────
    r = await send(a, "/api/suppliers", "POST", { name: "NC Test Hire Co", defaultNominal: "7700" });
    const sup = await json(r); if (sup.id) made.supplier.push(sup.id);
    ok(r.status === 200 && sup.defaultNominal === "7700", "a supplier can have a default nominal code");
    ok((await send(a, "/api/suppliers", "POST", { name: "NC Test Bad", defaultNominal: "12" })).status === 400, "a bad one is refused");
    r = await send(a, "/api/invoices", "POST", { type: "purchase", supplierId: sup.id, description: "NC test hire", netAmount: 100, vatAmount: 20, reference: "NC-1" });
    const pi = await json(r); if (pi.id) made.ci.push(pi.id);
    ok(r.status === 200 && pi.nominalCode === "7700", "a purchase invoice from them starts on their code");
    r = await send(a, `/api/invoices/${pi.id}`, "PUT", { nominalCode: "5100" });
    ok(r.status === 200 && (await json(r)).nominalCode === "5100", "and can be changed");
    ok((await send(a, `/api/invoices/${pi.id}`, "PUT", { nominalCode: "4" })).status === 400, "to a real code only");
    r = await send(a, "/api/invoices", "POST", { type: "sales", party: "NC Test Client", description: "NC test sale", lines: [
      { description: "Build", quantity: 1, unitPrice: 1000, vatRate: 20, nominalCode: "4004" },
      { description: "Hire", quantity: 1, unitPrice: 500, vatRate: 20, nominalCode: "4051" },
      { description: "Crew", quantity: 1, unitPrice: 250, vatRate: 20 },
    ] });
    const si = await json(r); if (si.id) made.ci.push(si.id);
    const siLines = await db.companyInvoiceLine.findMany({ where: { invoiceId: si.id }, orderBy: { sortOrder: "asc" } });
    ok(r.status === 200 && siLines.map(l => l.nominalCode).join() === "4004,4051,", "a sales invoice keeps each line's code");
    ok((await send(a, "/api/invoices", "POST", { type: "sales", party: "NC Test Client", description: "x", lines: [{ description: "Bad", quantity: 1, unitPrice: 1, vatRate: 20, nominalCode: "9876" }] })).status === 400, "a line code not on the list is refused");

    // ── The Sage export ──────────────────────────────────────────────────────
    const tag = Date.now().toString(36).toUpperCase().slice(-4);
    await db.supplier.update({ where: { id: sup.id }, data: { accountRef: `NS${tag}` } });
    const cl = await db.client.create({ data: { name: "NC Test Client Rec", type: "other", accountRef: `NC${tag}` } }); made.client.push(cl.id);
    await db.companyInvoice.update({ where: { id: si.id }, data: { clientId: cl.id, number: `NC${tag}1`, status: "sent", issueDate: new Date("2026-12-03") } });
    // Paid now: goes to Sage. Paid before the change (no paidAt): never does.
    r = await send(a, `/api/expenses/${e.j.id}`, "PUT", { status: "paid" });
    ok(r.status === 200 && !!(await db.productionExpense.findUnique({ where: { id: e.j.id } })).paidAt, "marking an expense paid notes when");
    const old = await db.productionExpense.create({ data: { description: "NC test old paid", status: "paid", nominalCode: "7400", netAmount: 5 } }); made.exp.push(old.id);
    const uncoded = await db.productionExpense.create({ data: { description: "NC test uncoded", status: "paid", paidAt: new Date(), netAmount: 7, nominalCode: null } }); made.exp.push(uncoded.id);
    d = await json(await a("/api/finance/sage"));
    ok(d.ready.byType.BP?.count >= 1 && d.ready.expenses >= 1, "paid expenses are ready for Sage as bank payments");
    ok(d.held.some(h => h.kind === "expense" && h.id === uncoded.id && /no nominal code/.test(h.why)), "one with no code is held back, saying so");
    ok(!d.held.some(h => h.kind === "expense" && h.id === old.id), "one paid before nominal codes isn't listed at all");
    r = await send(a, "/api/finance/sage", "POST");
    const ex = await json(r); if (ex.id) made.sage.push(ex.id);
    const file = await (await a(`/api/finance/sage/${ex.id}`)).text();
    const fl = file.split("\r\n");
    ok(r.status === 201 && fl.some(x => x.startsWith(`BP,1200,7402,0,02/12/2026,EXP${e.j.id},`) && x.includes(",20.00,T1,4.00,")), "the file has the expense as a BP from 1200 to its code, with VAT");
    ok(fl.some(x => x.startsWith(`PI,NS${tag},5100,`)) && fl.some(x => x.startsWith(`SI,NC${tag},4004,`) && x.includes(",1000.00,")) && fl.some(x => x.startsWith(`SI,NC${tag},4051,`)), "invoices go on their own codes");
    ok(fl.some(x => x.startsWith(`SI,NC${tag},4000,`) && x.includes(",250.00,")), "a line with no code goes on the sales default");
    ok(!file.includes(`EXP${old.id},`) && !file.includes(`EXP${uncoded.id},`), "nothing old or uncoded is in it");
    ok((await db.productionExpense.findUnique({ where: { id: e.j.id } })).sageExportId === ex.id, "the expense is marked as in Sage");
    r = await send(a, `/api/expenses/${e.j.id}`, "PUT", { nominalCode: "7400" });
    ok(r.status === 409, "once in Sage its code can't change here");
    ok((await a(`/api/finance/sage/${ex.id}`, { method: "DELETE" })).status === 200 && (await db.productionExpense.findUnique({ where: { id: e.j.id } })).sageExportId === null, "putting the export back puts the expense back too");
  } finally {
    if (made.sage.length) {
      for (const t of ["companyInvoice", "invoicePayment", "productionExpense"]) await db[t].updateMany({ where: { sageExportId: { in: made.sage } }, data: { sageExportId: null } });
      await db.sageExport.deleteMany({ where: { id: { in: made.sage } } });
    }
    if (made.exp.length) await db.productionExpense.deleteMany({ where: { id: { in: made.exp } } });
    if (made.ci.length) { await db.companyInvoiceLine.deleteMany({ where: { invoiceId: { in: made.ci } } }); await db.companyInvoice.deleteMany({ where: { id: { in: made.ci } } }); }
    if (made.supplier.length) await db.supplier.deleteMany({ where: { id: { in: made.supplier } } });
    if (made.client.length) await db.client.deleteMany({ where: { id: { in: made.client } } });
    await db.nominalCode.deleteMany({ where: { code: "7998" } });
    if (oldOther) await db.nominalCode.update({ where: { book_code: { book: "psg", code: "6900" } }, data: { name: oldOther.name, active: oldOther.active } });
    if (!had.size) await db.nominalCode.deleteMany({ where: { book: "psg" } }); // it was empty before: leave it so
    await db.setting.deleteMany({ where: { key: { startsWith: "nominal.category." } } });
    for (const s of oldCats) await db.setting.create({ data: { key: s.key, value: s.value } });
  }
});
