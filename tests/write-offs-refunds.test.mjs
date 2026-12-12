import crypto from "crypto";
import { run } from "./lib.mjs";
import { vatReliefFrom, writeOffRow, SAGE_DEFAULTS } from "../lib/sageCore.ts";

// Bad debts and refunds (13 Dec 2026, Toby: write off with VAT relief at 6 months). Nothing is exported:
// the Sage page is only read. Made-up ZZ client, removed at the end.
export default () => run("write-offs-refunds", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const from = vatReliefFrom("2026-01-10", "2026-02-09");
  ok(from?.toISOString().slice(0, 10) === "2026-08-09", "VAT relief: 6 months after the later of its date and its due date");
  let r = writeOffRow({ account: "ZZ", date: "2026-12-13", reference: "3140", amount: 1200, invNet: 1000, invVat: 200, vatRelief: true }, SAGE_DEFAULTS);
  ok(r.type === "SC" && r.nominal === "8100" && r.net === 1000 && r.tax === 200 && r.taxCode === "T1" && r.reference === "3140 W/O", "with relief: a credit to bad debts (8100), its VAT reclaimed");
  r = writeOffRow({ account: "ZZ", date: "2026-12-13", reference: "3140", amount: 1200, invNet: 1000, invVat: 200, vatRelief: false }, SAGE_DEFAULTS);
  ok(r.net === 1200 && r.tax === 0 && r.taxCode === "T9", "before 6 months: the whole amount, no VAT reclaimed");
  r = writeOffRow({ account: "ZZ", date: "2026-12-13", reference: "3140", amount: 600, invNet: 1000, invVat: 200, vatRelief: true }, SAGE_DEFAULTS);
  ok(r.net === 500 && r.tax === 100, "part paid first: VAT relief only on the part written off");

  const a = await login(users[3].email);
  const json = res => res.json().catch(() => ({}));
  const send = (path, method, body) => a(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const tag = crypto.randomBytes(3).toString("hex");
  const made = { client: null, invoices: [] };
  try {
    const c = await db.client.create({ data: { name: `ZZ Example Bad Debt ${tag}`, type: "promoter", accountRef: `ZB${tag}`.toUpperCase().slice(0, 8) } });
    made.client = c.id;
    const mk = (n, d) => db.companyInvoice.create({ data: { type: "sales", status: "sent", number: `ZZ${tag}${n}`, party: c.name, clientId: c.id, description: "ZZ", netAmount: 1000, vatAmount: 200, issueDate: new Date(d), dueDate: new Date(d) } });
    // Old enough for VAT relief, part paid
    const old = await mk(1, "2025-01-10");
    made.invoices.push(old.id);
    await send(`/api/invoices/${old.id}/payments`, "POST", { amount: 600, paidOn: "2025-03-01" });
    ok((await send(`/api/invoices/${old.id}/write-off`, "POST", { reason: "" })).status === 400, "a write-off needs a reason");
    let res = await send(`/api/invoices/${old.id}/write-off`, "POST", { reason: "ZZ company dissolved" });
    let j = await json(res);
    const o = await db.companyInvoice.findUnique({ where: { id: old.id }, include: { payments: true } });
    const w = o.payments.find(p => p.kind === "write_off");
    ok(res.status === 201 && o.status === "paid" && !!o.writtenOffAt && w?.amount === 600 && w.vatRelief && /reclaimed/.test(j.vatNote ?? ""), "6+ months overdue: £600 left written off, VAT relief on");
    const sage = await json(await a("/api/finance/sage"));
    ok((sage.ready?.byType?.SC?.count ?? 0) >= 1, "the write-off waits to go to Sage as a credit");
    ok((await send(`/api/invoices/${old.id}/write-off`, "POST", { reason: "again" })).status === 409, "nothing left: it can't be written off twice");
    // Taking the write-off off puts it back
    await send(`/api/invoices/${old.id}/payments/${w.id}`, "DELETE");
    const back = await db.companyInvoice.findUnique({ where: { id: old.id } });
    ok(back.status === "sent" && !back.writtenOffAt && Math.round(back.paidAmount) === 600, "taking the write-off off makes it owed again");

    // Too recent for VAT relief
    const recent = await mk(2, new Date(Date.now() - 30 * 864e5).toISOString());
    made.invoices.push(recent.id);
    res = await send(`/api/invoices/${recent.id}/write-off`, "POST", { reason: "ZZ won't pay" });
    j = await json(res);
    const rw = await db.invoicePayment.findFirst({ where: { invoiceId: recent.id, kind: "write_off" } });
    const todo = await db.sageAdjustment.findFirst({ where: { invoiceId: recent.id, kind: "manual" } });
    ok(res.status === 201 && rw && !rw.vatRelief && /can be reclaimed as bad debt relief from/.test(j.vatNote ?? "") && /claim VAT bad debt relief of £200\.00/.test(todo?.note ?? ""), "under 6 months: no VAT relief yet, and the Sage page says when it can be claimed");

    // Refund after a credit note on a paid invoice
    const paid = await mk(3, "2026-11-01");
    made.invoices.push(paid.id);
    await send(`/api/invoices/${paid.id}/payments`, "POST", { amount: 1200, paidOn: "2026-11-20" });
    ok((await send(`/api/invoices/${paid.id}/refund`, "POST", { amount: 100 })).status === 409, "nothing overpaid: no refund");
    const cn = await db.companyInvoice.create({ data: { type: "sales", kind: "credit", status: "sent", number: `ZZ${tag}C`, party: c.name, clientId: c.id, description: "ZZ credit", netAmount: 100, vatAmount: 20, creditForId: paid.id, issueDate: new Date() } });
    made.invoices.push(cn.id);
    // the credit note counts once the invoice is settled again (a payment touch does it)
    await send(`/api/invoices/${paid.id}`, "PUT", { notes: "settle" });
    const before = await db.companyInvoice.findUnique({ where: { id: paid.id } });
    ok(Math.round(before.paidAmount) === 1320, "with the credit note it's overpaid by £120");
    ok((await send(`/api/invoices/${paid.id}/refund`, "POST", { amount: 500 })).status === 400, "can't refund more than was overpaid");
    res = await send(`/api/invoices/${paid.id}/refund`, "POST", { amount: 120, paidOn: "2026-12-12" });
    const after = await db.companyInvoice.findUnique({ where: { id: paid.id } });
    const rf = await db.sageAdjustment.findFirst({ where: { invoiceId: paid.id, kind: "manual" } });
    ok(res.status === 201 && Math.round(after.paidAmount) === 1200 && after.status === "paid" && /record it in Sage as a customer refund/.test(rf?.note ?? ""), "£120 refunded: back to paid in full, and on the Sage page to record by hand");
    const stmt = await a(`/api/finance/statements/${c.id}`);
    ok(stmt.status === 200, "the client statement still builds with a write-off and a refund on it");
  } finally {
    await db.sageAdjustment.deleteMany({ where: { invoiceId: { in: made.invoices } } }).catch(() => {});
    await db.invoicePayment.deleteMany({ where: { invoiceId: { in: made.invoices } } }).catch(() => {});
    await db.invoiceHistory.deleteMany({ where: { invoiceId: { in: made.invoices } } }).catch(() => {});
    await db.companyInvoice.deleteMany({ where: { creditForId: { in: made.invoices } } }).catch(() => {});
    await db.companyInvoice.deleteMany({ where: { id: { in: made.invoices } } }).catch(() => {});
    if (made.client) await db.client.delete({ where: { id: made.client } }).catch(() => {});
  }
});
