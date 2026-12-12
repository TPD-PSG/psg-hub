import crypto from "crypto";
import { run } from "./lib.mjs";
import { guessStatementCols, statementLines, parseCsv, compareStatement } from "../lib/supplierStatementCore.ts";

// Checking a supplier's statement (13 Dec 2026). CSV reading and the comparison, then the route against
// a made-up ZZ supplier's invoices. The PDF reader (paid AI) is never called. Removed at the end.
export default () => run("supplier-statements", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const rows = parseCsv("Date,Type,Reference,Debit,Credit\n01/10/2026,Balance b/f,,100.00,\n05/10/2026,Invoice,INV-0101,600.00,\n06/10/2026,Invoice,INV-0102,240.00,\n10/10/2026,Credit Note,CN-7,,60.00\n20/10/2026,Payment,BACS,,600.00\n");
  const c = guessStatementCols(rows[0]);
  ok(c.debit === 3 && c.credit === 4 && c.ref === 2 && c.date === 0 && c.amount === -1, "Debit and Credit columns are recognised");
  const lines = statementLines(rows.slice(1), c);
  ok(lines.length === 4 && lines.map(l => l.kind).join(",") === "invoice,invoice,credit,payment" && lines[0].date === "2026-10-05", "balance line skipped; invoices, a credit note and a payment");
  const hub = [
    { id: 1, reference: "INV101", kind: "invoice", gross: 600, left: 0, status: "paid", issueDate: "2026-10-05", number: null },
    { id: 2, reference: "inv-0102", kind: "invoice", gross: 204, left: 204, status: "approved", issueDate: "2026-10-06", number: null },
    { id: 3, reference: "INV-0099", kind: "invoice", gross: 50, left: 50, status: "approved", issueDate: "2026-09-30", number: null },
    { id: 4, reference: "INV-0200", kind: "invoice", gross: 70, left: 70, status: "approved", issueDate: "2026-11-30", number: null },
  ];
  const out = compareStatement(lines, hub);
  const st = Object.fromEntries(out.rows.map(r => [r.ref, r.status]));
  ok(st["INV-0101"] === "paid_in_hub", "INV-0101 = INV101: we've paid it (send the remittance)");
  ok(st["INV-0102"] === "differs", "INV-0102: their £240 against our £204");
  ok(st["CN-7"] === "not_in_hub", "their credit note isn't in the Hub");
  ok(st["INV-0099"] === "not_on_statement" && !("INV-0200" in st), "our unpaid one before their last line is flagged; one after it isn't");
  ok(out.theirBalance === 180 && out.ourBalance === 324, "both balances");

  const a = await login(users[3].email);
  const tag = crypto.randomBytes(3).toString("hex");
  const made = { sup: null, inv: [] };
  try {
    const s = await db.supplier.create({ data: { name: `ZZ Example Supplier ${tag}` } });
    made.sup = s.id;
    const i = await db.companyInvoice.create({ data: { type: "purchase", status: "approved", supplierId: s.id, party: s.name, reference: `ZZ${tag}`, description: "ZZ", netAmount: 100, vatAmount: 20, issueDate: new Date("2026-10-01") } });
    made.inv.push(i.id);
    const res = await a("/api/finance/supplier-statements", { method: "POST", body: JSON.stringify({ supplierId: s.id, lines: [{ ref: `ZZ${tag}`, date: "2026-10-01", kind: "invoice", amount: 120 }, { ref: "ZZ-OTHER", date: "2026-10-02", kind: "invoice", amount: 10 }] }) });
    const j = await res.json();
    ok(res.status === 200 && j.rows[0].status === "ok" && j.rows[1].status === "not_in_hub" && j.ourBalance === 120 && j.theirBalance === 130, "the route compares with that supplier's invoices");
    ok((await a("/api/finance/supplier-statements", { method: "POST", body: JSON.stringify({ supplierId: s.id, lines: [] }) })).status === 400, "an empty statement is refused");
  } finally {
    await db.companyInvoice.deleteMany({ where: { id: { in: made.inv } } }).catch(() => {});
    if (made.sup) await db.supplier.delete({ where: { id: made.sup } }).catch(() => {});
  }
});
