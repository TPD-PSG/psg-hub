import { run } from "./lib.mjs";

// New accounts in the Sage export (13 Dec 2026): a client or supplier with no Sage code goes across anyway, with
// a code picked from their name (Finance can change it), and the export carries Sage's customer and supplier
// record files to import first. One with the same name as a coded record is held back instead. Putting the
// export back sends the accounts again; "Already in Sage" stops one being set up twice.
export default () => run("sage-new-accounts", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const a = await login(admin.email), m = await login(member.email);
  void free;
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: JSON.stringify(body ?? {}) });
  const made = { ci: [], client: [], supplier: [], exp: [] };
  const started = new Date();
  try {
    // ── The plain rules ──────────────────────────────────────────────────────
    const S = await import("../lib/sageCore.ts");
    ok(S.suggestAccountRef("1st Containers (UK) Ltd", new Set()) === "1STCONTA", "a code is the first 8 letters and numbers of the name, as Sage does it");
    ok(S.suggestAccountRef("1st Containers (UK) Ltd", new Set(["1STCONTA"])) === "1STCONT1" && S.suggestAccountRef("AB", new Set(["AB", "AB1"])) === "AB2", "if it's taken, the end becomes a number");
    ok(S.suggestAccountRef("!!!", new Set()) === null, "a name with no letters or numbers gets none");
    ok(S.sameName("Valda Energy Limited", "valda energy ltd") && !S.sameName("Valda", "Valda Energy"), "Ltd and Limited are the same name; a shorter name isn't");
    const ad = S.splitAddress("Unit 4, Hackney Wick Studios, 12 Main Road, London, Greater London, e95ln");
    ok(ad.street1 === "Unit 4" && ad.town === "London" && ad.county === "Greater London" && ad.postcode === "E9 5LN", "a typed address splits into Sage's lines, with the postcode in its own box");
    const csv = S.sageAccountsCsv([{ ref: "ZZEX", name: "ZZ Example Co", address: "1 Road\nLeeds\nLS1 1AA", email: "zz@example.test", termsDays: 14, nominal: "7400" }]);
    const cl = csv.split("\r\n");
    ok(!csv.startsWith("﻿") && cl[0].startsWith("Account Reference,Account Name,Street 1,") && cl[1].startsWith("ZZEX,ZZ Example Co,1 Road,,Leeds,,LS1 1AA,"), "the record file is in Sage's own column order, no BOM");
    ok(cl[1].includes(",14 days,14,,7400,") && cl[1].includes("zz@example.test"), "with payment terms, default nominal and email");

    // ── Set up ───────────────────────────────────────────────────────────────
    const tag = Date.now().toString(36).toUpperCase().slice(-4);
    const newco = await db.client.create({ data: { name: `ZZ Example Newco ${tag}`, type: "other", billingAddress: "2 Stage Lane\nBristol\nBS1 4DJ", billingEmail: "accounts@example.test", paymentTermsDays: 14 } });
    const timber = await db.supplier.create({ data: { name: `ZZ Example Timber ${tag}`, email: "timber@example.test", address: "Yard 3, Stoke-on-Trent, ST4 2AA", defaultNominal: "5000" } });
    const twinA = await db.supplier.create({ data: { name: `ZZ Example Twin ${tag} Ltd`, accountRef: `ZW${tag}` } });
    const twinB = await db.supplier.create({ data: { name: `ZZ Example Twin ${tag} Limited` } });
    made.client.push(newco.id); made.supplier.push(timber.id, twinA.id, twinB.id);
    const mk = over => db.companyInvoice.create({ data: { description: "ZZ Example", issueDate: new Date("2026-11-20"), status: "sent", ...over } });
    const si = await mk({ type: "sales", kind: "invoice", party: newco.name, clientId: newco.id, number: `ZZN${tag}`, netAmount: 100, vatAmount: 20, lines: { create: [{ description: "Work", quantity: 1, unitPrice: 100, vatRate: 20 }] } });
    const pi = await mk({ type: "purchase", kind: "invoice", party: timber.name, supplierId: timber.id, reference: `ZZT-${tag}`, netAmount: 50, vatAmount: 10, approval: "approved" });
    const pt = await mk({ type: "purchase", kind: "invoice", party: twinB.name, supplierId: twinB.id, reference: `ZZW-${tag}`, netAmount: 5, vatAmount: 1, approval: "approved" });
    made.ci.push(si.id, pi.id, pt.id);

    // ── What the screen shows ────────────────────────────────────────────────
    let d = await json(await a("/api/finance/sage"));
    const nw = (type, id) => d.newAccounts?.find(n => n.type === type && n.id === id);
    ok(nw("sales", newco.id) && /^ZZEXAM/.test(nw("sales", newco.id).ref) && nw("sales", newco.id).invoices === 1 && !nw("sales", newco.id).chosen, "a client with no code is listed as a new account, with a picked code");
    ok(/^ZZEXAM/.test(nw("purchase", timber.id)?.ref ?? "") && nw("purchase", timber.id).invoices === 1, "so is a supplier");
    ok(!d.held.some(h => h.id === si.id || h.id === pi.id), "neither is held back");
    const tw = d.held.find(h => h.id === pt.id);
    ok(tw && /same name/.test(tw.why) && tw.why.includes(`ZW${tag}`) && !nw("purchase", twinB.id), "one with the same name as a coded supplier is held back, naming the other's code");

    // ── Finance change the code ──────────────────────────────────────────────
    ok((await send(m, "/api/finance/sage/account-ref", "POST", { type: "sales", id: newco.id, ref: `ZN${tag}`, isNew: true })).status === 403, "only Finance change it");
    let r = await send(a, "/api/finance/sage/account-ref", "POST", { type: "sales", id: newco.id, ref: `zn${tag}`, isNew: true });
    let row = await db.client.findUnique({ where: { id: newco.id } });
    ok(r.status === 200 && row.accountRef === `ZN${tag}` && row.sageNew === true, "Finance can change a new account's code; it stays new");
    d = await json(await a("/api/finance/sage"));
    ok(nw("sales", newco.id)?.ref === `ZN${tag}` && nw("sales", newco.id).chosen, "and it goes under that code");
    const timberRef = nw("purchase", timber.id)?.ref;

    // ── The export ───────────────────────────────────────────────────────────
    r = await send(a, "/api/finance/sage", "POST");
    d = await json(r);
    ok(r.status === 201 && d.id, "the export is made");
    const e1 = d.id; made.exp.push(e1);
    row = await db.client.findUnique({ where: { id: newco.id } });
    const trow = await db.supplier.findUnique({ where: { id: timber.id } });
    ok(row.accountRef === `ZN${tag}` && !row.sageNew && row.sageSetupId === e1, "the client keeps their code, marked as set up by that export");
    ok(trow.accountRef === timberRef && trow.sageSetupId === e1, "the supplier keeps the picked code");
    r = await a(`/api/finance/sage/${e1}?file=customers`);
    const cust = await r.text();
    ok(r.status === 200 && /new customers \d+/.test(r.headers.get("content-disposition") ?? ""), "the new customers file downloads");
    ok(cust.split("\r\n").some(x => x.startsWith(`ZN${tag},ZZ Example Newco ${tag},2 Stage Lane,,Bristol,,BS1 4DJ,`) && x.includes(",14 days,14,") && x.includes("accounts@example.test")), "with the client's address, terms and billing email");
    const supp = await (await a(`/api/finance/sage/${e1}?file=suppliers`)).text();
    ok(supp.split("\r\n").some(x => x.startsWith(`${timberRef},ZZ Example Timber ${tag},Yard 3,,Stoke-on-Trent,,ST4 2AA,`) && x.includes(",5000,") && x.includes("timber@example.test")), "and the suppliers file has the supplier, with their default nominal");
    const tx = await (await a(`/api/finance/sage/${e1}`)).text();
    ok(tx.includes(`SI,ZN${tag},`) && tx.includes(`PI,${timberRef},`) && !tx.includes(`ZZW-${tag}`), "the transactions use the new codes; the held-back one isn't there");
    d = await json(await a("/api/finance/sage"));
    const ex = d.exports.find(x => x.id === e1);
    ok(ex && ex.newCustomers >= 1 && ex.newSuppliers >= 1, "the export list says how many accounts it set up");
    ok(!nw("sales", newco.id) && !nw("purchase", timber.id), "they're not new any more");

    // ── Putting it back sends them again ─────────────────────────────────────
    ok((await a(`/api/finance/sage/${e1}`, { method: "DELETE" })).status === 200, "the export can be put back");
    row = await db.client.findUnique({ where: { id: newco.id } });
    ok(row.sageNew && row.accountRef === `ZN${tag}` && row.sageSetupId === null, "the client is new again, with the same code");
    d = await json(await a("/api/finance/sage"));
    ok(nw("sales", newco.id)?.ref === `ZN${tag}`, "and goes in the next export");

    // ── Already in Sage ──────────────────────────────────────────────────────
    r = await send(a, "/api/finance/sage/account-ref", "POST", { type: "sales", id: newco.id, ref: `ZN${tag}` });
    d = await json(await a("/api/finance/sage"));
    ok(r.status === 200 && !(await db.client.findUnique({ where: { id: newco.id } })).sageNew && !nw("sales", newco.id), "\"Already in Sage\" stops it being set up again");
    r = await send(a, "/api/finance/sage/account-ref", "POST", { type: "purchase", id: twinB.id, ref: `ZB${tag}`, isNew: true });
    d = await json(await a("/api/finance/sage"));
    ok(r.status === 200 && nw("purchase", twinB.id)?.ref === `ZB${tag}` && !d.held.some(h => h.id === pt.id), "a held-back one given its own code with \"Set up as new\" goes as a new account");
  } catch (e) {
    results.push(`FAIL  sage-new-accounts crashed: ${e.message}`);
  } finally {
    if (made.exp.length) {
      await db.companyInvoice.updateMany({ where: { sageExportId: { in: made.exp } }, data: { sageExportId: null } });
      await db.invoicePayment.updateMany({ where: { sageExportId: { in: made.exp } }, data: { sageExportId: null } });
      await db.productionExpense.updateMany({ where: { sageExportId: { in: made.exp } }, data: { sageExportId: null } });
      await db.bankLine.updateMany({ where: { sageExportId: { in: made.exp } }, data: { sageExportId: null } });
      await db.sageAdjustment.updateMany({ where: { sageExportId: { in: made.exp } }, data: { sageExportId: null } });
      // Codes the export gave other records go back to none
      for (const t of [db.client, db.supplier]) await t.updateMany({ where: { sageSetupId: { in: made.exp } }, data: { accountRef: null, sageNew: false, sageSetupId: null } });
      for (const t of [db.client, db.supplier]) await t.updateMany({ where: { sageNew: true, sageSetupId: null, accountRef: { not: null }, updatedAt: { gte: started }, id: { notIn: [...made.client, ...made.supplier] } }, data: { accountRef: null, sageNew: false } });
      await db.sageExport.deleteMany({ where: { id: { in: made.exp } } });
    }
    await db.invoiceHistory.deleteMany({ where: { invoiceId: { in: made.ci } } }).catch(() => {});
    await db.companyInvoiceLine.deleteMany({ where: { invoiceId: { in: made.ci } } });
    await db.companyInvoice.deleteMany({ where: { id: { in: made.ci } } });
    await db.client.deleteMany({ where: { id: { in: made.client } } });
    await db.supplier.deleteMany({ where: { id: { in: made.supplier } } });
  }
});
