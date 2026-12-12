import crypto from "crypto";
import { run } from "./lib.mjs";
import { guessCols, moneyOf, dateOf, receiptsFrom, parseCsv, verdicts } from "../lib/sageReceiptsCore.ts";

// Payments from a Sage 50 report (13 Dec 2026). Reading the CSV, then matching against made-up ZZ
// invoices, recording, uploading twice, and checking nothing goes back to Sage. Removed at the end.
export default () => run("sage-receipts", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const c = guessCols(["No", "Type", "A/C", "Date", "Inv Ref", "Details", "Amount"]);
  ok(c.ref === 4 && c.amount === 6 && c.date === 3 && c.type === 1, "Sage's audit trail headings are recognised");
  ok(moneyOf("£1,200.50") === 1200.5 && moneyOf("(100.00)") === -100 && moneyOf("") === null, "amounts with £, commas and brackets");
  ok(dateOf("31/12/2026") === "2026-12-31" && dateOf("5/1/26") === "2026-01-05" && dateOf("2026-03-04") === "2026-03-04" && dateOf("13/13/2026") === null, "UK and ISO dates");
  const rows = parseCsv('No,Type,A/C,Date,Inv Ref,Details,Amount\n1,SI,ZZ,01/11/2026,3140,Invoice,1200.00\n2,SR,ZZ,20/11/2026,3140,Receipt,"1,200.00"\n3,SA,ZZ,21/11/2026,,On account,50\n');
  const rs = receiptsFrom(rows.slice(1), c);
  ok(rs.length === 1 && rs[0].amount === 1200 && rs[0].line === 3, "only receipts (SR/SA) with a reference are used");
  const v = verdicts([{ line: 2, ref: "INV 3140", amount: 600, date: "2026-11-20", type: "SR" }, { line: 3, ref: "3140", amount: 700, date: "2026-11-21", type: "SR" }],
    [{ id: 1, number: "3140", party: "ZZ", gross: 1200, paid: 0, status: "sent", payments: [] }]);
  ok(v[0].status === "record" && v[0].invoiceId === 1 && v[1].status === "over", "\"INV 3140\" matches 3140; two receipts can't pay more than is left");

  const a = await login(users[3].email);
  const json = res => res.json().catch(() => ({}));
  const post = body => a("/api/finance/sage/receipts", { method: "POST", body: JSON.stringify(body) });
  const tag = crypto.randomBytes(3).toString("hex");
  const ids = [];
  try {
    const mk = (n, data = {}) => db.companyInvoice.create({ data: { type: "sales", status: "sent", number: `ZZR${tag}${n}`, party: `ZZ Example Receipts ${tag}`, description: "ZZ", netAmount: 1000, vatAmount: 200, issueDate: new Date("2026-11-01"), ...data } }).then(x => { ids.push(x.id); return x; });
    const i1 = await mk(1), i2 = await mk(2), iv = await mk(3, { status: "void" });
    const receipts = [
      { line: 2, ref: i1.number, amount: 1200, date: "2026-11-20" },
      { line: 3, ref: i2.number, amount: 500, date: "2026-11-21" },
      { line: 4, ref: iv.number, amount: 100, date: "2026-11-22" },
      { line: 5, ref: `ZZNOPE${tag}`, amount: 100, date: "2026-11-22" },
    ];
    let res = await post({ receipts });
    let j = await json(res);
    ok(res.status === 200 && j.verdicts.map(x => x.status).join(",") === "record,record,void,no_invoice", "checking: two to record, a void one and an unknown one skipped");
    ok((await db.invoicePayment.count({ where: { invoiceId: { in: ids } } })) === 0, "checking records nothing");
    res = await post({ receipts, apply: true });
    j = await json(res);
    const a1 = await db.companyInvoice.findUnique({ where: { id: i1.id } }), a2 = await db.companyInvoice.findUnique({ where: { id: i2.id } });
    const pays = await db.invoicePayment.findMany({ where: { invoiceId: { in: ids } } });
    ok(j.recorded === 2 && a1.status === "paid" && Math.round(a2.paidAmount) === 500 && a2.status !== "paid" && pays.every(p => p.fromSage), "recorded: one paid in full, one part paid, marked as from Sage");
    j = await json(await post({ receipts }));
    ok(j.verdicts[0].status === "already" && j.verdicts[1].status === "already", "uploading the same report again skips them");
    // The export only picks up payments with no export and not from Sage
    const waiting = await db.invoicePayment.count({ where: { invoiceId: { in: ids }, sageExportId: null, kind: { not: "refund" }, fromSage: false } });
    ok(waiting === 0, "payments from Sage aren't sent back to Sage");
    ok((await post({ receipts: [] })).status === 400, "an empty file is refused");
  } finally {
    await db.invoiceHistory.deleteMany({ where: { invoiceId: { in: ids } } }).catch(() => {});
    await db.invoicePayment.deleteMany({ where: { invoiceId: { in: ids } } }).catch(() => {});
    await db.companyInvoice.deleteMany({ where: { id: { in: ids } } }).catch(() => {});
  }
});
