import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { activityLine, kindOf, suggestOut, wiseCsvLines } from "../lib/wiseCore.ts";
import { parseCsv } from "../lib/teamtrackImportCore.ts";
import { bankLineRow, SAGE_DEFAULTS } from "../lib/sageCore.ts";

// Wise money out and matching by itself (13 Dec 2026). Reading money out, the suggestions, then a ZZ
// Wise CSV uploaded against ZZ supplier invoices, an expense and a payee rule, dated 2099 so nothing real is
// near. All removed at the end.
export default () => run("wise-money-out", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  // Reading money out from the activity list
  ok(activityLine({ id: "c1", type: "CARD_PAYMENT", title: "ZZ Café", primaryAmount: "12.50 GBP", status: "COMPLETED" })?.direction === "out", "card spend with no sign is money out");
  ok(activityLine({ id: "c2", type: "CARD_PAYMENT", title: "ZZ Café", primaryAmount: "12.50 GBP", status: "COMPLETED" })?.kind === "card", "…marked as card");
  ok(activityLine({ id: "d1", type: "DIRECT_DEBIT_TRANSACTION", title: "ZZ Energy", primaryAmount: "- 45 GBP", status: "COMPLETED" })?.kind === "direct_debit", "a direct debit is money out, marked as one");
  ok(activityLine({ id: "t1", type: "TRANSFER", title: "ZZ Supplier", primaryAmount: "<negative>- 300 GBP</negative>", status: "COMPLETED" })?.amount === 300, "a transfer out reads the amount without the sign");
  ok(activityLine({ id: "t2", type: "TRANSFER", title: "ZZ Client", primaryAmount: "<positive>+ 300 GBP</positive>", status: "COMPLETED" })?.direction === "in", "a transfer in is still money in");
  ok(activityLine({ id: "i1", type: "INTERBALANCE", title: "To EUR", primaryAmount: "- 100 GBP", status: "COMPLETED" }) === null, "moving money between our own balances is left out");
  ok(activityLine({ id: "f1", type: "BALANCE_ASSET_FEE", title: "Wise", primaryAmount: "1.20 GBP", status: "COMPLETED" })?.kind === "fee" && kindOf("BATCH_TRANSFER") === "transfer", "fees and batch payments are told apart");
  const csvRows = wiseCsvLines(parseCsv("TransferWise ID,Date,Amount,Currency,Description,Payment Reference,Payer Name,Payee Name,Merchant,Transaction Details Type\nT-1,10-12-2026,-250.00,GBP,Sent money,INV 77,,ZZ Supplier Ltd,,TRANSFER\nC-2,11-12-2026,-9.99,GBP,Card,,,,ZZ Shop,CARD\n"));
  ok(Array.isArray(csvRows) && csvRows.length === 2 && csvRows[0].direction === "out" && csvRows[0].counterparty === "ZZ Supplier Ltd" && csvRows[1].kind === "card" && csvRows[1].counterparty === "ZZ Shop", "a Wise CSV gives money out too, with the payee or shop");
  // Suggestions
  const day = new Date("2099-06-10T12:00:00Z");
  const sug = suggestOut({ amount: 120, date: day, counterparty: "ZZ Example Supplier Ltd", reference: "ZZINV-9", description: null, kind: "transfer" },
    [{ id: 1, ref: "ZZINV-9", party: "ZZ Example Supplier Ltd", left: 120, gross: 120, paid: false }, { id: 2, ref: "OTHER", party: "Someone Else", left: 120, gross: 120, paid: false }], []);
  ok(sug[0]?.id === 1 && sug[0].score >= 100, "a transfer suggests the supplier invoice by its number, amount and name");
  const sugE = suggestOut({ amount: 23.4, date: day, counterparty: "ZZ Coffee Bar", reference: null, description: null, kind: "card" }, [], [{ id: 5, label: "Coffees", gross: 23.4, date: new Date("2099-06-09T09:00:00Z"), supplier: "ZZ Coffee Bar", paid: false }]);
  ok(sugE[0]?.kind === "expense" && sugE[0].id === 5, "card spend suggests the expense with the same amount, near the date");
  // Sage rows for coded lines
  const row = bankLineRow({ id: 7, direction: "out", date: day, details: "ZZ Energy", amount: 120, vat: 20, nominal: "7200", tax: "standard" }, SAGE_DEFAULTS);
  ok(row.type === "BP" && row.net === 100 && row.tax === 20 && row.taxCode === "T1" && row.reference === "WISE7", "a coded payment goes to Sage as a bank payment, net and VAT split");
  ok(bankLineRow({ id: 8, direction: "out", date: day, details: "Bank charge", amount: 5, vat: 0, nominal: "7900", tax: "exempt" }, SAGE_DEFAULTS).taxCode === "T2", "exempt is T2");

  // Through the Hub: upload a Wise CSV and watch what it matches by itself
  const a = await login(users[3].email);
  const saved = {}; let ent = null;
  const json = r => r.json().catch(() => ({}));
  const tag = crypto.randomBytes(3).toString("hex");
  // Each made-up name gets its own word, so they don't look alike to the matcher
  const [w1, w2, w3, w4, w5] = Array.from({ length: 5 }, () => crypto.randomBytes(3).toString("hex"));
  const invIds = [], expIds = [];
  const nominal = (await db.nominalCode.findFirst({ where: { active: true }, select: { code: true } }))?.code;
  try {
    const mk = d => db.companyInvoice.create({ data: { type: "purchase", party: `ZZ Example Supplier ${w1}`, description: "ZZ", issueDate: day, ...d } }).then(x => { invIds.push(x.id); return x; });
    const owed = await mk({ status: "received", reference: `ZZINV${tag}`, netAmount: 100, vatAmount: 20 });
    const paid = await mk({ status: "paid", reference: `ZZPAID${tag}`, netAmount: 50, vatAmount: 10, paidAmount: 60, party: `ZZ Paid Vendor ${w2}` });
    const exp = await db.productionExpense.create({ data: { description: `ZZ coffees ${tag}`, supplier: `ZZ Coffee ${w3}`, netAmount: 19.5, vatAmount: 3.9, date: day, status: "approved" } });
    expIds.push(exp.id);
    if (nominal) await db.bankPayeeRule.create({ data: { payee: `zz energy ${w4}`, nominalCode: nominal, taxCode: "standard", details: "ZZ power" } });
    const csv = [
      "TransferWise ID,Date,Amount,Currency,Description,Payment Reference,Payer Name,Payee Name,Merchant,Transaction Details Type",
      `ZZT1-${tag},10-06-2099,-120.00,GBP,Sent,ZZINV${tag},,ZZ Example Supplier ${w1},,TRANSFER`,
      `ZZT2-${tag},10-06-2099,-60.00,GBP,Sent,,,ZZ Paid Vendor ${w2},,TRANSFER`,
      `ZZC3-${tag},10-06-2099,-23.40,GBP,Card,,,,ZZ Coffee ${w3},CARD`,
      `ZZD4-${tag},10-06-2099,-90.00,GBP,Direct debit,,,ZZ Energy ${w4},,DIRECT_DEBIT`,
      `ZZX5-${tag},10-06-2099,-99.00,GBP,Card,,,,ZZ Unknown ${w5},CARD`,
    ].join("\n");
    const up = await json(await a("/api/finance/bank", { method: "POST", body: JSON.stringify({ action: "csv", csv }) }));
    ok(up.added === 5, "the CSV's five payments out are added");
    // From a CSV (round 5 audit): only the supplier invoice named in the reference is matched by itself
    let csvLines = Object.fromEntries((await db.bankLine.findMany({ where: { externalId: { endsWith: tag } } })).map(l => [l.externalId.slice(0, 4), l]));
    ok(csvLines.ZZT1?.status === "matched" && ["ZZT2", "ZZC3", "ZZD4", "ZZX5"].every(k => csvLines[k]?.status === "new" && csvLines[k].source === "csv"), "from a CSV, only the invoice named in the reference is matched by itself; the rest wait for Finance");
    const again = await json(await a("/api/finance/bank", { method: "POST", body: JSON.stringify({ action: "csv", csv }) }));
    ok(again.added === 0, "the same CSV again adds nothing");
    // The same payments read by the feed are matched by themselves as before
    await db.bankLine.updateMany({ where: { externalId: { endsWith: tag }, status: "new" }, data: { source: "wise" } });
    await json(await a("/api/finance/bank", { method: "POST", body: JSON.stringify({ action: "csv", csv: `${csv.split("\n")[0]}\nZZX6-${tag},10-06-2099,-77.00,GBP,Card,,,,ZZ Other ${w5}x,CARD` }) }));
    const lines = Object.fromEntries((await db.bankLine.findMany({ where: { externalId: { endsWith: tag } } })).map(l => [l.externalId.slice(0, 4), l]));
    const owedNow = await db.companyInvoice.findUnique({ where: { id: owed.id }, select: { paidAmount: true, status: true } });
    ok(lines.ZZT1?.status === "matched" && lines.ZZT1.auto && owedNow.paidAmount === 120 && owedNow.status === "paid", "a transfer with the invoice number and right amount pays the supplier invoice by itself");
    ok(lines.ZZT2?.status === "matched" && lines.ZZT2.invoiceId === paid.id && !lines.ZZT2.paymentId && (await db.invoicePayment.count({ where: { invoiceId: paid.id } })) === 0, "one already paid (by a payment run) is ticked off, not paid twice");
    const expNow = await db.productionExpense.findUnique({ where: { id: exp.id }, select: { status: true } });
    ok(lines.ZZC3?.status === "matched" && lines.ZZC3.expenseId === exp.id && expNow.status === "paid", "card spend matches its expense by itself and marks it paid");
    if (nominal) ok(lines.ZZD4?.status === "coded" && lines.ZZD4.nominalCode === nominal && lines.ZZD4.vat === 15, "a direct debit from a remembered payee is coded by itself (VAT a sixth)");
    ok(lines.ZZX5?.status === "new", "a payment it isn't sure of waits for Finance");
    // Undo puts things back
    ok((await a(`/api/finance/bank/${lines.ZZC3.id}`, { method: "PUT", body: JSON.stringify({ action: "undo" }) })).status === 200 && (await db.productionExpense.findUnique({ where: { id: exp.id } })).status === "approved", "undo puts the expense back as it was");
    ok((await a(`/api/finance/bank/${lines.ZZT1.id}`, { method: "PUT", body: JSON.stringify({ action: "undo" }) })).status === 200 && (await db.companyInvoice.findUnique({ where: { id: owed.id } })).paidAmount === 0, "undo takes the supplier payment off again");
    // Finance code the unknown one, with a receipt
    if (nominal) {
      const bad = await a(`/api/finance/bank/${lines.ZZX5.id}`, { method: "PUT", body: JSON.stringify({ action: "code", nominalCode: nominal, tax: "standard", vat: 150 }) });
      ok(bad.status === 400, "VAT more than the amount is refused");
      const r = await a(`/api/finance/bank/${lines.ZZX5.id}`, { method: "PUT", body: JSON.stringify({ action: "code", nominalCode: nominal, tax: "standard", vat: "16.50", details: "ZZ parts", remember: true }) });
      const l5 = await db.bankLine.findUnique({ where: { id: lines.ZZX5.id } });
      ok(r.status === 200 && l5.status === "coded" && l5.vat === 16.5 && !l5.auto, "Finance code a payment by hand");
      ok(!!(await db.bankPayeeRule.findUnique({ where: { payee: `zz unknown ${w5}` } })), "…and the payee is remembered for next time");
      const vat = await json(await a("/api/finance/vat?from=2099-06-01&to=2099-06-30"));
      ok(vat.counts?.bankLines >= 2 && vat.boxes.box4 >= 31.5, "coded payments count in the VAT summary");
    }
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
    const fd = new FormData(); fd.append("file", new Blob([png], { type: "image/png" }), "zz-receipt.png");
    const upR = await fetch(`${BASE}/api/finance/bank/${lines.ZZX5.id}/receipt`, { method: "POST", body: fd, headers: { cookie: a.cookie } });
    const got = await a(`/api/finance/bank/${lines.ZZX5.id}/receipt`);
    ok(upR.status === 200 && got.status === 200 && (await got.arrayBuffer()).byteLength === png.length, "a receipt is uploaded on a payment and can be opened");
    const view = await json(await a("/api/finance/bank"));
    ok(Array.isArray(view.out) && view.out.some(l => l.externalId === `ZZT1-${tag}`), "money out waiting shows in its own list");

    // The Wise balance fills in a company's bank balance on Cash flow (13 Dec 2026)
    const keep = await db.setting.findMany({ where: { key: { in: ["wise.balances", "wise.entityId"] } } });
    saved.settings = keep;
    ent = await db.entity.create({ data: { name: `ZZ Example Bank Co ${tag}` } });
    await db.setting.upsert({ where: { key: "wise.balances" }, update: { value: JSON.stringify({ at: new Date().toISOString(), list: [{ currency: "GBP", value: 4321.5 }] }) }, create: { key: "wise.balances", value: JSON.stringify({ at: new Date().toISOString(), list: [{ currency: "GBP", value: 4321.5 }] }) } });
    const post = body => a("/api/finance/bank", { method: "POST", body: JSON.stringify(body) });
    ok((await post({ action: "entity", entityId: 999999 })).status === 400, "the Wise account has to belong to a real company");
    ok((await post({ action: "entity", entityId: ent.id })).status === 200, "Finance chooses whose bank balance Wise fills in");
    let bb = await db.bankBalance.findMany({ where: { entityId: ent.id } });
    ok(bb.length === 1 && bb[0].amount === 4321.5 && bb[0].notes?.includes("Wise"), "the pounds balance goes straight in as that company's bank balance");
    await post({ action: "entity", entityId: ent.id });
    bb = await db.bankBalance.findMany({ where: { entityId: ent.id } });
    ok(bb.length === 1, "choosing it again the same day updates it rather than adding another");
    const st = await json(await a("/api/finance/bank"));
    ok(st.status?.entityId === ent.id && st.status.balances?.list?.[0]?.value === 4321.5 && st.entities?.some(e => e.id === ent.id), "the Bank tab shows the balance and the company chosen");
    ok((await post({ action: "entity", entityId: null })).status === 200 && !(await db.setting.findUnique({ where: { key: "wise.entityId" } })), "and it can be switched off");
  } finally {
    if (saved.settings) {
      await db.setting.deleteMany({ where: { key: { in: ["wise.balances", "wise.entityId"] } } });
      for (const s of saved.settings) await db.setting.create({ data: { key: s.key, value: s.value } });
    }
    if (ent) { await db.bankBalance.deleteMany({ where: { entityId: ent.id } }); await db.entity.delete({ where: { id: ent.id } }); }
    const ls = await db.bankLine.findMany({ where: { externalId: { endsWith: tag } }, select: { id: true, paymentId: true } });
    await db.invoicePayment.deleteMany({ where: { invoiceId: { in: invIds } } }).catch(() => {});
    await db.bankLine.deleteMany({ where: { id: { in: ls.map(l => l.id) } } }).catch(() => {});
    await db.invoiceHistory?.deleteMany?.({ where: { invoiceId: { in: invIds } } }).catch(() => {});
    await db.companyInvoice.deleteMany({ where: { id: { in: invIds } } }).catch(() => {});
    await db.productionExpense.deleteMany({ where: { id: { in: expIds } } }).catch(() => {});
    await db.bankPayeeRule.deleteMany({ where: { payee: { in: [`zz energy ${w4}`, `zz unknown ${w5}`] } } }).catch(() => {});
  }
});
