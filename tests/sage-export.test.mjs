import { run } from "./lib.mjs";

// Sage 50 export (6 Dec 2026): the import file's rules, what's held back and why, making a batch that
// marks what's in it, downloading it again, putting back only the latest, and Sage account codes.
export default () => run("sage-export", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const a = await login(admin.email), f = await login(free.email), m = await login(member.email);
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: JSON.stringify(body ?? {}) });
  const made = { ci: [], client: [], supplier: [], exp: [] };
  const firstExport = (await db.sageExport.findFirst({ orderBy: { id: "desc" }, select: { id: true } }))?.id ?? 0;
  const oldSettings = await db.setting.findMany({ where: { key: { startsWith: "sage." } } });
  const started = new Date();
  try {
    // ── The plain rules ──────────────────────────────────────────────────────
    const S = await import("../lib/sageCore.ts");
    const D = S.SAGE_DEFAULTS;
    ok(S.sageDate("2026-03-04T23:30:00Z") === "04/03/2026", "dates are day/month/year");
    ok(S.goodAccountRef("HACKNEY") && !S.goodAccountRef("hackney") && !S.goodAccountRef("TOOLONGREF") && S.cleanAccountRef(" hack-ney 1 ") === "HACKNEY1", "account codes are up to 8 capital letters or numbers");
    let rows = S.invoiceRows({ type: "sales", kind: "invoice", account: "AB", date: "2026-11-01", reference: "3146", details: "x", net: 100, vat: 20 }, D);
    ok(rows.length === 1 && rows[0].type === "SI" && rows[0].nominal === "4000" && rows[0].taxCode === "T1" && rows[0].tax === 20, "a sales invoice is one SI row on sales, with VAT");
    rows = S.invoiceRows({ type: "purchase", kind: "credit", account: "AB", date: "2026-11-01", reference: "C1", details: "x", net: -50, vat: 0 }, D);
    ok(rows[0].type === "PC" && rows[0].net === 50 && rows[0].taxCode === "T0" && rows[0].nominal === "5000", "a supplier credit is a PC row, never minus, zero-rated when there's no VAT");
    rows = S.invoiceRows({ type: "sales", kind: "invoice", account: "AB", date: "2026-11-01", reference: "3147", details: "x", net: 150, vat: 20.01,
      lines: [{ quantity: 1, unitPrice: 100, vatRate: 20 }, { quantity: 2, unitPrice: 25, vatRate: 0 }] }, D);
    ok(rows.length === 2 && rows[0].net === 100 && rows[0].taxCode === "T1" && rows[1].net === 50 && rows[1].taxCode === "T0", "lines at two VAT rates make two rows");
    ok(Math.round((rows[0].tax + rows[1].tax) * 100) === 2001, "and the rows add up to the invoice's VAT exactly");
    const pr = S.paymentRow({ type: "purchase", account: "AB", date: "2026-11-05", reference: "C1", amount: 12.5, method: "bank" }, D);
    ok(pr.type === "PP" && pr.nominal === "1200" && pr.taxCode === "T9" && pr.tax === 0, "a payment out is PP from the bank, outside VAT");
    const csv = S.sageCsv([pr, ...S.invoiceRows({ type: "sales", kind: "invoice", account: "AB", date: "2026-11-09", reference: "=1+1", details: "Line\none", net: 1, vat: 0 }, D)], D, "Test");
    const lines = csv.split("\r\n");
    ok(!csv.startsWith("﻿") && lines[0] === S.SAGE_HEADER.join(","), "the file starts with Sage's header and no BOM");
    ok(lines[1].startsWith("SI,AB,4000,0,09/11/2026,'=1+1,Line one,1.00,T0,0.00,") && lines[2].startsWith("PP,"), "invoices go before payments; formula-looking text is made safe");

    // ── Access ───────────────────────────────────────────────────────────────
    ok((await f("/api/finance/sage")).status === 403 && (await m("/api/finance/sage")).status === 403, "only Finance can see the Sage export");
    ok((await send(m, "/api/finance/sage", "POST")).status === 403 && (await send(m, "/api/finance/sage/account-ref", "POST", { type: "sales", id: 1, ref: "X" })).status === 403, "or make one, or set Sage codes");

    // ── Set up ───────────────────────────────────────────────────────────────
    const tag = Date.now().toString(36).toUpperCase().slice(-4);
    const cOk = await db.client.create({ data: { name: "SG Test Client", type: "other", accountRef: `ZQ${tag}` } });
    const cNo = await db.client.create({ data: { name: "SG Test Nocode", type: "other" } });
    const sOk = await db.supplier.create({ data: { name: "SG Test Supplier", accountRef: `ZS${tag}` } });
    const sLong = await db.supplier.create({ data: { name: "SG Test Longcode", accountRef: "WAYTOOLONG" } });
    made.client.push(cOk.id, cNo.id); made.supplier.push(sOk.id, sLong.id);
    const mk = (over) => db.companyInvoice.create({ data: { description: "SG test", issueDate: new Date("2026-11-20"), status: "sent", ...over } });
    const i1 = await mk({ type: "sales", kind: "invoice", party: cOk.name, clientId: cOk.id, number: `SG${tag}1`, netAmount: 100, vatAmount: 20, lines: { create: [{ description: "Work", quantity: 1, unitPrice: 100, vatRate: 20 }] } });
    const i2 = await mk({ type: "sales", kind: "invoice", party: cOk.name, clientId: cOk.id, number: `SG${tag}2`, netAmount: 150, vatAmount: 20, lines: { create: [{ description: "A", quantity: 1, unitPrice: 100, vatRate: 20 }, { description: "B", quantity: 1, unitPrice: 50, vatRate: 0 }] } });
    const i3 = await mk({ type: "sales", kind: "invoice", party: cNo.name, clientId: cNo.id, number: `SG${tag}3`, netAmount: 10, vatAmount: 2 });
    const i4 = await mk({ type: "sales", kind: "invoice", party: "SG Test Unlinked", number: `SG${tag}4`, netAmount: 10, vatAmount: 2 });
    const i5 = await mk({ type: "sales", kind: "invoice", party: cOk.name, clientId: cOk.id, netAmount: 5, vatAmount: 1, status: "draft" });
    const p1 = await mk({ type: "purchase", kind: "invoice", party: sOk.name, supplierId: sOk.id, reference: "", netAmount: 200, vatAmount: 40, approval: "approved" });
    const p2 = await mk({ type: "purchase", kind: "invoice", party: sOk.name, supplierId: sOk.id, reference: "SGW-1", netAmount: 30, vatAmount: 6, approval: "waiting" });
    const p3 = await mk({ type: "purchase", kind: "invoice", party: sLong.name, supplierId: sLong.id, reference: "SGL-1", netAmount: 30, vatAmount: 6, approval: "approved" });
    made.ci.push(i1.id, i2.id, i3.id, i4.id, i5.id, p1.id, p2.id, p3.id);
    const pay1 = await db.invoicePayment.create({ data: { invoiceId: i1.id, amount: 50, paidOn: new Date("2026-11-25"), method: "bank" } });
    const pay5 = await db.invoicePayment.create({ data: { invoiceId: i5.id, amount: 6, paidOn: new Date("2026-11-25") } });
    await db.invoicePayment.create({ data: { invoiceId: p1.id, amount: 240, paidOn: new Date("2026-11-26"), method: "bank" } });

    // ── What's ready and what's held back ────────────────────────────────────
    let d = await json(await a("/api/finance/sage"));
    const held = id => d.held.find(h => h.kind === "invoice" && h.id === id);
    ok(d.settings?.salesNominal && d.ready?.rows > 0 && d.ready.byType.SI && d.ready.byType.PI && d.ready.byType.SR && d.ready.byType.PP, "the screen shows what's ready by Sage type");
    ok(!held(i3.id) && d.newAccounts?.some(n => n.type === "sales" && n.id === cNo.id && /^SGTEST/.test(n.ref)), "a client with no Sage code goes as a new account, with a code made from their name (13 Dec 2026)");
    ok(/not linked to a client/.test(held(i4.id)?.why), "so is a name not linked to a client");
    ok(/longer than Sage's 8/.test(held(p3.id)?.why), "and a supplier code too long for Sage");
    ok(!held(i5.id) && !held(p2.id) && !d.held.some(h => h.kind === "invoice" && [i1.id, i2.id, p1.id].includes(h.id)), "drafts and unapproved supplier invoices aren't listed; good ones aren't held");
    ok(/no number yet/.test(d.held.find(h => h.kind === "payment" && h.id === pay5.id)?.why), "a payment on an unnumbered invoice waits for it");

    // ── Sage codes ───────────────────────────────────────────────────────────
    ok((await send(a, "/api/finance/sage/account-ref", "POST", { type: "sales", id: cNo.id, ref: "NINECHARS" })).status === 400, "a code longer than 8 is refused");
    let r = await send(a, "/api/finance/sage/account-ref", "POST", { type: "sales", id: cNo.id, ref: `zq${tag}` });
    ok(r.status === 409 && /SG Test Client/.test((await json(r)).error), "and so is one another client already has");
    ok((await send(a, "/api/finance/sage/account-ref", "POST", { type: "nonsense", id: cNo.id, ref: "X" })).status === 400, "it has to say client or supplier");
    r = await send(a, "/api/finance/sage/account-ref", "POST", { type: "sales", id: cNo.id, ref: `zn-${tag}` });
    ok(r.status === 200 && (await db.client.findUnique({ where: { id: cNo.id } })).accountRef === `ZN${tag}`, "a good one is saved in capitals");
    d = await json(await a("/api/finance/sage"));
    ok(!held(i3.id) && !d.newAccounts.some(n => n.type === "sales" && n.id === cNo.id), "and that client's invoice goes under it, no longer as a new account");

    // ── Settings ─────────────────────────────────────────────────────────────
    ok((await send(a, "/api/finance/sage/settings", "PUT", { salesNominal: "40" })).status === 400 && (await send(a, "/api/finance/sage/settings", "PUT", { standardTax: "VAT" })).status === 400, "nominal and tax codes have to look like Sage's");
    ok((await send(m, "/api/finance/sage/settings", "PUT", { salesNominal: "4010" })).status === 403, "only Finance changes them");
    r = await send(a, "/api/finance/sage/settings", "PUT", { salesNominal: "4010", standardTax: "t1" });
    ok(r.status === 200 && (await json(r)).salesNominal === "4010", "Finance can set their own nominal codes");

    // ── Make a batch ─────────────────────────────────────────────────────────
    r = await send(a, "/api/finance/sage", "POST");
    d = await json(r);
    ok(r.status === 201 && d.id > firstExport, "Finance makes the Sage file");
    const e1 = d.id; made.exp.push(e1);
    const marked = await db.companyInvoice.findMany({ where: { id: { in: made.ci } }, select: { id: true, sageExportId: true } });
    const exp = id => marked.find(x => x.id === id).sageExportId;
    ok([i1.id, i2.id, i3.id, p1.id].every(id => exp(id) === e1) && [i4.id, i5.id, p2.id, p3.id].every(id => exp(id) === null), "what went is marked; what was held back isn't");
    ok((await db.invoicePayment.findUnique({ where: { id: pay1.id } })).sageExportId === e1 && (await db.invoicePayment.findUnique({ where: { id: pay5.id } })).sageExportId === null, "and so are the payments that went");
    r = await a(`/api/finance/sage/${e1}`);
    const file = await r.text();
    const fl = file.split("\r\n");
    ok(r.status === 200 && (r.headers.get("content-type") ?? "").startsWith("text/csv") && /Sage 50 import \d+/.test(r.headers.get("content-disposition") ?? ""), "it downloads as a CSV, again whenever needed");
    ok(fl.some(x => x.startsWith(`SI,ZQ${tag},4010,0,20/11/2026,SG${tag}1,SG test,100.00,T1,20.00,`)), "a sales invoice row uses the client's code and Finance's nominal");
    ok(fl.filter(x => x.includes(`,SG${tag}2,`) && x.startsWith("SI,")).length === 2, "the mixed-VAT invoice is two rows");
    ok(fl.some(x => x.startsWith(`PI,ZS${tag},5000,0,20/11/2026,HUB${p1.id},`) && x.includes(`,HUB${p1.id},`)), "a supplier invoice with no number of theirs uses the Hub's");
    ok(fl.some(x => x.startsWith(`SR,ZQ${tag},1200,`) && x.includes(",50.00,T9,0.00,")) && fl.some(x => x.startsWith(`PP,ZS${tag},1200,`) && x.includes(",240.00,T9,")), "payments in and out are there");
    ok(fl.findIndex(x => x.startsWith("SR,")) > fl.findLastIndex(x => /^(SI|SC|PI|PC),/.test(x)), "after all the invoices");
    ok(!file.includes(`SG${tag}4`) && !file.includes("SGW-1") && !file.includes("SGL-1"), "nothing held back or unapproved is in it");
    r = await send(a, "/api/finance/sage", "POST");
    ok(r.status === 400 && /Nothing new/.test((await json(r)).error), "pressing it again makes nothing: it all went already");

    // ── Next batch: only what's new ──────────────────────────────────────────
    const pay2 = await db.invoicePayment.create({ data: { invoiceId: i2.id, amount: 170, paidOn: new Date("2026-12-01"), method: "bank" } });
    r = await send(a, "/api/finance/sage", "POST");
    d = await json(r);
    const e2 = d.id; if (e2) made.exp.push(e2);
    const f2 = await (await a(`/api/finance/sage/${e2}`)).text();
    ok(r.status === 201 && f2.split("\r\n").filter(Boolean).length === 2 && f2.includes(`SR,ZQ${tag},1200,0,01/12/2026,SG${tag}2,`), "a later payment on an exported invoice goes on its own next time");

    // ── Putting back ─────────────────────────────────────────────────────────
    r = await a(`/api/finance/sage/${e1}`, { method: "DELETE" });
    ok(r.status === 409 && /later/.test((await json(r)).error), "an older batch can't be put back while a later one stands");
    ok((await m(`/api/finance/sage/${e2}`, { method: "DELETE" })).status === 403, "only Finance puts one back");
    ok((await a(`/api/finance/sage/${e2}`, { method: "DELETE" })).status === 200 && (await db.invoicePayment.findUnique({ where: { id: pay2.id } })).sageExportId === null, "the latest can be put back, and its payment will go again");
    ok((await a(`/api/finance/sage/${e2}`, { method: "DELETE" })).status === 409, "it can't be put back twice");
    r = await a(`/api/finance/sage/${e1}`, { method: "DELETE" });
    const back = await db.companyInvoice.findUnique({ where: { id: i1.id } });
    const ex1 = await db.sageExport.findUnique({ where: { id: e1 } });
    ok(r.status === 200 && back.sageExportId === null && ex1.undoneById === admin.id && !!ex1.undoneAt, "then the one before, recording who put it back");
    d = await json(await a("/api/finance/sage"));
    ok(d.exports.find(x => x.id === e1)?.undoneBy && d.exports.find(x => x.id === e1)?.summary?.SI?.count >= 3, "the list keeps put-back batches, with their totals");
  } finally {
    // Put back anything still marked by this test's batches, then remove them (and any codes they gave out)
    if (made.exp.length) {
      for (const t of [db.client, db.supplier]) await t.updateMany({ where: { sageSetupId: { in: made.exp } }, data: { accountRef: null, sageNew: false, sageSetupId: null } });
      for (const t of [db.client, db.supplier]) await t.updateMany({ where: { sageNew: true, sageSetupId: null, accountRef: { not: null }, updatedAt: { gte: started } }, data: { accountRef: null, sageNew: false } });
      await db.companyInvoice.updateMany({ where: { sageExportId: { in: made.exp } }, data: { sageExportId: null } });
      await db.invoicePayment.updateMany({ where: { sageExportId: { in: made.exp } }, data: { sageExportId: null } });
      await db.sageExport.deleteMany({ where: { id: { in: made.exp } } });
    }
    if (made.ci.length) { await db.invoicePayment.deleteMany({ where: { invoiceId: { in: made.ci } } }); await db.companyInvoiceLine.deleteMany({ where: { invoiceId: { in: made.ci } } }); await db.companyInvoice.deleteMany({ where: { id: { in: made.ci } } }); }
    if (made.client.length) await db.client.deleteMany({ where: { id: { in: made.client } } });
    if (made.supplier.length) await db.supplier.deleteMany({ where: { id: { in: made.supplier } } });
    await db.setting.deleteMany({ where: { key: { startsWith: "sage." } } });
    for (const s of oldSettings) await db.setting.create({ data: { key: s.key, value: s.value } });
  }
});
