import { run } from "./lib.mjs";

// Supplier bank details and the Wise batch file (6 Dec 2026). Bank details are Finance-only, kept off
// the supplier record, logged, and the rest of Finance is told of any change. A payment run's Wise
// file follows Wise's own "Send to bank accounts" template. The bank details here are made up.
export default () => run("supplier-bank-wise", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const a = await login(admin.email), f = await login(free.email), m = await login(member.email);
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: JSON.stringify(body) });
  const made = { ci: [], runs: [], sup: [], entity: null };
  try {
    // ── The rules, on their own ──────────────────────────────────────────────
    const W = await import("../lib/wiseCsv.ts");
    ok(W.normSortCode("12-34-56") === "123456" && W.normSortCode("12 34 56") === "123456" && W.normSortCode("12345") === null && W.normSortCode("ab-cd-ef") === null, "sort codes: 6 numbers, dashes or spaces allowed");
    ok(W.normAccountNumber("1234 5678") === "12345678" && W.normAccountNumber("1234567") === null && W.normAccountNumber(12345678) === null, "account numbers: 8 numbers");
    ok(W.maskAccount("12345678") === "••••5678" && W.showSortCode("123456") === "12-34-56", "account numbers are masked to the last 4");
    ok("error" in W.checkBank({ accountName: "", sortCode: "123456", accountNumber: "12345678" }) && W.checkBank({ accountName: " Timber  Co ", sortCode: "12-34-56", accountNumber: "12345678", receiverType: "nonsense" }).bank?.receiverType === "BUSINESS", "a name is needed; anything but PERSON is a business");
    const pay = W.wisePayments([{ reference: "INV-2231", amount: 100 }, { reference: "INV/2232 #b", amount: 50.005 }, { reference: null, amount: 5 }, { reference: "A very long invoice number 123456", amount: 1 }], 12);
    ok(pay.length === 4 && pay[0].reference === "INV-2231" && pay[1].reference === "INV/2232 b" && pay[1].amount === 50.01 && pay[2].reference === "PSG PAY RUN 12" && pay[3].reference.length <= 18, "one payment per invoice, each referenced by the supplier's invoice number (the run if it has none), in 18 characters");
    const cr = W.wisePayments([{ reference: "INV-1", amount: 100 }, { reference: "CN-1", amount: -30 }], 7);
    ok(cr.length === 1 && cr[0].amount === 70 && cr[0].reference === "PSG PAY RUN 7", "with a credit note: one payment for the lot, referencing the run");
    ok(W.bankRefs([{ reference: "INV/2232 #b", amount: 50 }, { reference: null, amount: 5 }], "TWS 3").join("|") === "INV/2232 b|TWS PAY RUN 3" && W.bankRefs([{ reference: "INV-1", amount: 100 }, { reference: "CN-1", amount: -30 }], "TWS 3").join("|") === "TWS PAY RUN 3|TWS PAY RUN 3", "the remittance shows each payment's reference exactly as it reaches their bank");
    const csv = W.buildWiseCsv([{ name: "=Evil, \"Co\"", reference: "PSG PAY RUN 1", receiverType: "PERSON", amount: 1234.5, sortCode: "012345", accountNumber: "01234567" }]);
    const [head, row] = csv.split("\r\n");
    ok(head === "name,recipientEmail,paymentReference,referenceNumber,receiverType,amountCurrency,amount,sourceCurrency,targetCurrency,sortCode,accountNumber", "the header is Wise's template, word for word");
    ok(row === `"'=Evil, ""Co""",,PSG PAY RUN 1,,PERSON,source,1234.50,GBP,GBP,012345,01234567`, "a row: quoted where needed, no formulas, pounds to 2 places, leading zeros kept");

    // ── Set up ───────────────────────────────────────────────────────────────
    const s1 = await db.supplier.create({ data: { name: "SB Test Timber", email: "accounts@sb-timber.example.test" } });
    const s2 = await db.supplier.create({ data: { name: "SB Test Paint" } });
    made.sup.push(s1.id, s2.id);

    // ── Who can see and change them ──────────────────────────────────────────
    const good = { accountName: "SB Test Timber Ltd", sortCode: "11-22-33", accountNumber: "44556677", receiverType: "BUSINESS" };
    ok((await f(`/api/finance/suppliers/${s1.id}/bank`)).status === 403 && (await m(`/api/finance/suppliers/${s1.id}/bank`)).status === 403, "only Finance can see bank details");
    ok((await send(m, `/api/finance/suppliers/${s1.id}/bank`, "PUT", good)).status === 403, "or change them");
    let r = await send(a, `/api/finance/suppliers/${s1.id}/bank`, "PUT", { ...good, accountNumber: "123" });
    ok(r.status === 400 && (await json(r)).error?.includes("8 numbers"), "a wrong account number is refused");
    r = await send(a, `/api/finance/suppliers/${s1.id}/bank`, "PUT", good);
    let d = await json(r);
    ok(r.status === 200 && d.changed === true && d.bank?.sortCode === "11-22-33" && d.bank.accountNumber === "44556677" && d.bank.recent === true, "Finance saves them; just added counts as recent");
    d = await json(await a("/api/suppliers"));
    const asList = Array.isArray(d) ? d.find(s => s.id === s1.id) : null;
    ok(!JSON.stringify(asList ?? {}).includes("44556677") && !JSON.stringify(asList ?? {}).includes("112233"), "the suppliers list other sections read doesn't carry them");
    ok(!!(await db.supplierBankChange.findFirst({ where: { supplierId: s1.id, what: "added", byId: admin.id } })), "adding them is logged");
    ok((await json(await send(a, `/api/finance/suppliers/${s1.id}/bank`, "PUT", good))).changed === false, "saving the same again changes nothing");
    r = await send(a, `/api/finance/suppliers/${s1.id}/bank`, "PUT", { ...good, accountNumber: "99887766" });
    const ch = await db.supplierBankChange.findFirst({ where: { supplierId: s1.id, what: "changed" } });
    ok(r.status === 200 && ch?.before?.includes("••••6677") && ch.after?.includes("••••7766") && !ch.before.includes("44556677"), "a change is logged, with only the last 4 digits");
    const notes = await db.notification.findMany({ where: { kind: "supplier_bank_changed", title: { contains: "SB Test Timber" } } });
    const changedNote = notes.find(n => n.title.includes("changed"));
    ok(notes.every(n => !n.body.includes("99887766") && !n.body.includes("44556677")) && (!changedNote || (changedNote.body.includes("••••6677") && changedNote.body.includes("••••7766"))), "anyone told sees only the last 4 digits, old and new");
    ok(!(await db.notification.findFirst({ where: { kind: "supplier_bank_changed", userId: admin.id, title: { contains: "SB Test Timber" } } })), "whoever made the change isn't told about their own change");
    d = await json(await a(`/api/finance/suppliers/${s1.id}/bank`));
    ok(d.history?.length === 2 && d.history[0].what === "changed", "the log of changes shows newest first");

    // ── The Wise file for a run ──────────────────────────────────────────────
    made.entity = await db.entity.create({ data: { name: "SB test company", slug: "sb-test-co" } });
    const inv = (over) => db.companyInvoice.create({ data: { type: "purchase", kind: "invoice", description: "SB test", status: "received", approval: "approved", entityId: made.entity.id, issueDate: new Date("2026-11-20"), ...over } });
    const i1 = await inv({ party: "SB Test Timber", supplierId: s1.id, reference: "SBT-1", netAmount: 100, vatAmount: 20 });
    const i2 = await inv({ party: "SB Test Timber", supplierId: s1.id, reference: "SBT-2", netAmount: 50, vatAmount: 10 });
    const i3 = await inv({ party: "SB Test Paint", supplierId: s2.id, reference: "SBP-1", netAmount: 10, vatAmount: 2 });
    made.ci.push(i1.id, i2.id, i3.id);
    d = await json(await send(a, "/api/finance/payment-runs", "POST", { payOn: "2026-12-04", entityId: made.entity.id, items: [{ invoiceId: i1.id }, { invoiceId: i2.id }, { invoiceId: i3.id }] }));
    if (d.id) made.runs.push(d.id);
    const runId = d.id, runNo = d.code ?? (await json(await a(`/api/finance/payment-runs/${d.id}`))).code;
    ok((await m(`/api/finance/payment-runs/${runId}/wise`)).status === 403, "only Finance can download the Wise file");
    r = await a(`/api/finance/payment-runs/${runId}/wise`);
    d = await json(r);
    ok(r.status === 400 && d.missing?.length === 1 && d.missing[0] === "SB Test Paint", "it says who's missing bank details instead of making a part file");
    d = await json(await a(`/api/finance/payment-runs/${runId}`));
    const tg = d.groups?.find(g => g.party === "SB Test Timber"), pg = d.groups?.find(g => g.party === "SB Test Paint");
    ok(tg?.bank?.masked === "••••7766" && tg.bank.recent === true && !JSON.stringify(d).includes("99887766") && pg?.bank === null, "the run shows each supplier's bank, masked, and flags a recent change");
    await send(a, `/api/finance/suppliers/${s2.id}/bank`, "PUT", { accountName: "Jo Painter", sortCode: "010203", accountNumber: "00112233", receiverType: "PERSON" });
    r = await a(`/api/finance/payment-runs/${runId}/wise`);
    const text = await r.text();
    const rows = text.trim().split("\r\n");
    ok(r.status === 200 && (r.headers.get("content-type") ?? "").startsWith("text/csv") && (r.headers.get("content-disposition") ?? "").includes(`Wise payment run ${runNo}`), "then it downloads as a CSV named after the run");
    ok(rows.length === 4 && rows[0].startsWith("name,recipientEmail,"), "one payment per invoice, under Wise's header");
    ok(rows.includes("SB Test Timber Ltd,,SBT-1,,BUSINESS,source,120.00,GBP,GBP,112233,99887766") && rows.includes("SB Test Timber Ltd,,SBT-2,,BUSINESS,source,60.00,GBP,GBP,112233,99887766"), "a supplier with two invoices: two payments, each with its invoice number");
    // A copy of each Wise file made is kept on the run (18 Dec 2026)
    const kept = (await json(await a(`/api/finance/payment-runs/${runId}`))).wiseFiles ?? [];
    ok(kept.length === 1 && kept[0].payments === 3 && kept[0].fileName.includes(runNo) && !JSON.stringify(kept).includes("99887766"), "a copy of the Wise file is kept on the run (the list shows no bank details)");
    const logsBefore = await db.supplierBankChange.count({ where: { what: "exported" } });
    ok(kept[0] && (await m(`/api/finance/payment-runs/${runId}/copies/${kept[0].id}?kind=wise`)).status === 403, "only Finance can open the copy");
    const copyRes = kept[0] ? await a(`/api/finance/payment-runs/${runId}/copies/${kept[0].id}?kind=wise`) : null;
    ok(copyRes?.status === 200 && (await copyRes.text()) === text, "the copy is the file exactly as it was made");
    ok((await db.supplierBankChange.count({ where: { what: "exported" } })) > logsBefore, "opening the copy is logged on the suppliers' bank details");
    ok(rows.includes("Jo Painter,,SBP-1,,PERSON,source,12.00,GBP,GBP,010203,00112233"), "a person with one invoice: its number as the reference");
    r = await a(`/api/finance/suppliers/${s2.id}/bank`, { method: "DELETE" });
    ok(r.status === 200 && !(await db.supplierBank.findUnique({ where: { supplierId: s2.id } })) && !!(await db.supplierBankChange.findFirst({ where: { supplierId: s2.id, what: "removed" } })), "Finance can remove them, and that's logged too");
  } finally {
    await db.notification.deleteMany({ where: { kind: "supplier_bank_changed", title: { contains: "SB Test" } } });
    if (made.runs.length) await db.paymentRun.deleteMany({ where: { id: { in: made.runs } } });
    if (made.ci.length) { await db.invoicePayment.deleteMany({ where: { invoiceId: { in: made.ci } } }); await db.companyInvoice.deleteMany({ where: { id: { in: made.ci } } }); }
    if (made.sup.length) { await db.supplierBankChange.deleteMany({ where: { supplierId: { in: made.sup } } }); await db.supplierBank.deleteMany({ where: { supplierId: { in: made.sup } } }); await db.supplier.deleteMany({ where: { id: { in: made.sup } } }); }
    if (made.entity) await db.entity.delete({ where: { id: made.entity.id } });
  }
});
