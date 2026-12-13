import { run } from "./lib.mjs";

// TWS is its own Sage company (13 Dec 2026): a nominal list per Sage company, loading one from Sage, the
// Sage export split by company (its own account codes and settings), suppliers' TWS codes, and the VAT
// summary for each company apart.
export default () => run("tws-sage", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , , admin] = users;
  const a = await login(admin.email), f = await login(free.email);
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: JSON.stringify(body ?? {}) });
  const made = { ci: [], client: [], supplier: [], entity: [] };
  const hadTws = (await db.nominalCode.count({ where: { book: "tws" } })) > 0;
  const oldTws = await db.nominalCode.findMany({ where: { book: "tws" } });
  const oldSettings = await db.setting.findMany({ where: { key: { startsWith: "sage.tws." } } });
  try {
    // ── The plain rules ──────────────────────────────────────────────────────
    const N = await import("../lib/nominalCore.ts");
    const pdf = "Nominal codes\nN/C  Name   Inactive   Debit  Credit\n0010 Freehold Property\n2100 Creditors Control Account                1610.00\n4004 Workshop\n4004 Workshop twice\n7400 Travelling   Yes";
    const p = N.parseSageNominalList(pdf);
    ok(p.length === 4 && p[1].name === "Creditors Control Account" && p[3].name === "Travelling" && p.filter(x => x.code === "4004").length === 1, "Sage's nominal report is read: code and name, figures dropped, each code once");
    const c = N.parseSageNominalList('"N/C","Name"\n"4000","Production Management"\n4004,Workshop\n5000;Materials');
    ok(c.length === 3 && c[0].code === "4000" && c[2].name === "Materials", "and so is a CSV export");
    ok(N.readBook("tws") === "tws" && N.readBook("x") === "psg" && N.readBook(undefined) === "psg", "anything but tws is PSG's book");

    // ── Two lists ────────────────────────────────────────────────────────────
    let r = await a("/api/finance/nominal-codes?book=tws&all=1");
    let d = await json(r);
    ok(r.status === 200 && d.book === "tws" && d.codes.length > 100 && d.books?.some(b => b.key === "tws"), "TWS has its own list (a copy of PSG's to start with) and the page says who uses each");
    const text = Array.from({ length: 12 }, (_, i) => `${7990 + i} ZZ Example TWS code ${i}`).join("\n") + "\n4004 ZZ Example Workshop TWS";
    ok((await send(f, "/api/finance/nominal-codes", "POST", { book: "tws", text })).status === 403, "only Finance can load a list from Sage");
    ok((await send(a, "/api/finance/nominal-codes", "POST", { book: "tws", text: "hello" })).status === 400, "something that isn't a nominal list is refused");
    r = await send(a, "/api/finance/nominal-codes", "POST", { book: "tws", text });
    d = await json(r);
    ok(r.status === 200 && d.total === 13 && d.hidden > 50, "loading TWS's list adds and renames its codes and hides the rest");
    ok(d.codes.find(x => x.code === "4004")?.name === "ZZ Example Workshop TWS" && d.codes.find(x => x.code === "7400")?.active === false, "4004 takes TWS's name; 7400, not in the file, is hidden");
    d = await json(await a("/api/finance/nominal-codes?book=psg"));
    ok(d.codes.find(x => x.code === "4004")?.name !== "ZZ Example Workshop TWS" && d.codes.some(x => x.code === "7400"), "PSG's list is untouched");

    // ── A TWS company, its invoices and suppliers ────────────────────────────
    const tag = Date.now().toString(36).toUpperCase().slice(-4);
    const ent = await db.entity.create({ data: { name: `ZZ Example TWS ${tag}`, sageBook: "tws" } });
    made.entity.push(ent.id);
    const vpBefore = await json(await a("/api/finance/vat?from=2026-11-01&to=2026-11-30&book=psg"));
    const psgSalesBefore = (await json(await a("/api/finance/sage?book=psg"))).settings?.salesNominal;
    d = await json(await a(`/api/finance/nominal-codes?entityId=${ent.id}`));
    ok(d.book === "tws", "a TWS company's codes come from TWS's list");
    const cl = await db.client.create({ data: { name: `ZZ Example TWS client ${tag}`, type: "other", accountRef: `ZP${tag}` } });
    const sup = await db.supplier.create({ data: { name: `ZZ Example TWS supplier ${tag}`, accountRef: `ZR${tag}` } });
    made.client.push(cl.id); made.supplier.push(sup.id);
    r = await send(a, "/api/invoices", "POST", { type: "sales", clientId: cl.id, description: "ZZ Example TWS build", entityId: ent.id, netAmount: 100, vatAmount: 20, nominalCode: "7400" });
    ok(r.status === 400 && /TWS's/.test((await json(r)).error ?? ""), "a TWS invoice can't use a code hidden on TWS's list");
    r = await send(a, "/api/invoices", "POST", { type: "sales", clientId: cl.id, description: "ZZ Example TWS build", entityId: ent.id, netAmount: 100, vatAmount: 20, nominalCode: "4004" });
    const inv = await json(r);
    if (inv.id) made.ci.push(inv.id);
    ok(r.status === 200 && inv.nominalCode === "4004", "but can use one on it");
    await db.companyInvoice.update({ where: { id: inv.id }, data: { number: `ZZT${tag}`, issueDate: new Date("2026-11-20"), status: "sent" } });

    r = await send(a, `/api/suppliers/${sup.id}`, "PUT", { name: sup.name, twsDefaultNominal: "7400" });
    ok(r.status === 400, "a supplier's TWS code has to be on TWS's list");
    r = await send(a, `/api/suppliers/${sup.id}`, "PUT", { name: sup.name, twsDefaultNominal: "7991" });
    ok(r.status === 200 && (await db.supplier.findUnique({ where: { id: sup.id } })).twsDefaultNominal === "7991", "a supplier has a code for their TWS invoices");
    r = await send(a, "/api/invoices", "POST", { type: "purchase", supplierId: sup.id, description: "ZZ Example TWS timber", entityId: ent.id, netAmount: 50, vatAmount: 10 });
    const pinv = await json(r);
    if (pinv.id) made.ci.push(pinv.id);
    ok(r.status === 200 && pinv.nominalCode === "7991", "a TWS supplier invoice with no code takes the supplier's TWS code");

    // ── The Sage export, per company ─────────────────────────────────────────
    let tws = await json(await a("/api/finance/sage?book=tws"));
    let psg = await json(await a("/api/finance/sage?book=psg"));
    const heldTws = tws.held?.find(h => h.id === inv.id);
    ok(tws.book === "tws" && !heldTws && tws.newAccounts?.some(n => n.type === "sales" && n.id === cl.id), "in TWS's export the client goes as a new TWS account until they have a TWS code (their PSG one doesn't count)");
    ok(!psg.held?.some(h => h.id === inv.id), "and it isn't in PSG's export at all");
    ok((await send(a, "/api/finance/sage/account-ref", "POST", { type: "sales", id: cl.id, ref: `ZT${tag}`, book: "tws" })).status === 200, "Finance give the client their TWS account code");
    const clNow = await db.client.findUnique({ where: { id: cl.id } });
    ok(clNow.twsAccountRef === `ZT${tag}` && clNow.accountRef === `ZP${tag}`, "it's kept apart from their PSG code");
    tws = await json(await a("/api/finance/sage?book=tws"));
    ok(!tws.held?.some(h => h.id === inv.id) && !tws.newAccounts.some(n => n.type === "sales" && n.id === cl.id) && tws.ready.rows >= 1, "now it's ready for TWS's Sage under that code");
    r = await send(a, "/api/finance/sage/settings", "PUT", { book: "tws", salesNominal: "4004" });
    ok(r.status === 200 && (await json(await a("/api/finance/sage?book=tws"))).settings.salesNominal === "4004" && (await json(await a("/api/finance/sage?book=psg"))).settings.salesNominal === psgSalesBefore, "TWS's Sage settings are its own");

    // ── VAT summary, per company ─────────────────────────────────────────────
    const vt = await json(await a("/api/finance/vat?from=2026-11-01&to=2026-11-30&book=tws"));
    const vp = await json(await a("/api/finance/vat?from=2026-11-01&to=2026-11-30&book=psg"));
    ok(vt.book === "tws" && vt.boxes.parts.salesVat >= 20 && vt.counts.sales >= 1, "TWS's VAT return counts the TWS invoice");
    ok(vp.counts.sales === vpBefore.counts.sales && vp.boxes.parts.salesVat === vpBefore.boxes.parts.salesVat, "PSG's doesn't");
  } catch (e) {
    results.push(`FAIL  tws-sage crashed: ${e.message}`);
  } finally {
    await db.invoicePayment.deleteMany({ where: { invoiceId: { in: made.ci } } });
    await db.companyInvoiceLine.deleteMany({ where: { invoiceId: { in: made.ci } } });
    await db.invoiceHistory.deleteMany({ where: { invoiceId: { in: made.ci } } }).catch(() => {});
    await db.companyInvoice.deleteMany({ where: { id: { in: made.ci } } });
    await db.client.deleteMany({ where: { id: { in: made.client } } });
    await db.supplier.deleteMany({ where: { id: { in: made.supplier } } });
    await db.entity.deleteMany({ where: { id: { in: made.entity } } });
    // TWS's list and settings as they were
    await db.nominalCode.deleteMany({ where: { book: "tws" } });
    if (hadTws) for (const n of oldTws) await db.nominalCode.create({ data: n });
    await db.setting.deleteMany({ where: { key: { startsWith: "sage.tws." } } });
    for (const s of oldSettings) await db.setting.create({ data: s });
  }
});
