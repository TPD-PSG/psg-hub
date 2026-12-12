import crypto from "crypto";
import { run } from "./lib.mjs";
import { currencyOf, bodyInGbp, toGbp, fromGbp } from "../lib/currencyCore.ts";

// Invoices in another currency (13 Dec 2026). Amounts stay in pounds; prices typed in euros are turned
// into pounds and back without drifting. Made-up ZZ invoices, removed at the end.
export default () => run("invoice-currency", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  ok("error" in currencyOf({ currency: "EUR" }) && "error" in currencyOf({ currency: "JPY", exchangeRate: 1 }) && currencyOf({}).currency === "GBP", "a rate is needed for euros; only £, € and $");
  ok(fromGbp(toGbp(1000, 1.17), 1.17) === 1000 && fromGbp(toGbp(333.33, 1.1693), 1.1693) === 333.33, "€ → £ → € comes back to the same price");
  const b = bodyInGbp({ foreignPrices: true, lines: [{ unitPrice: 1170, quantity: 1 }], netAmount: 117 }, { currency: "EUR", exchangeRate: 1.17 });
  ok(b.lines[0].unitPrice === 1000 && b.netAmount === 100, "prices typed in euros become pounds");
  ok(bodyInGbp({ lines: [{ unitPrice: 50 }] }, { currency: "EUR", exchangeRate: 1.17 }).lines[0].unitPrice === 50, "nothing is converted unless the form says its prices are in the currency");

  const a = await login(users[3].email);
  const json = r => r.json().catch(() => ({}));
  const tag = crypto.randomBytes(3).toString("hex");
  const ids = [];
  try {
    const base = { type: "sales", party: `ZZ Example Euro Client ${tag}`, description: "ZZ euro job", issueDate: "2026-12-01" };
    ok((await a("/api/invoices", { method: "POST", body: JSON.stringify({ ...base, currency: "EUR", lines: [{ description: "ZZ", quantity: 1, unitPrice: 100, vatRate: 20 }] }) })).status === 400, "euros without a rate are refused");
    let r = await a("/api/invoices", { method: "POST", body: JSON.stringify({ ...base, currency: "EUR", exchangeRate: 1.17, foreignPrices: true, lines: [{ description: "ZZ set build", quantity: 2, unitPrice: 585, vatRate: 20 }] }) });
    const inv = await json(r);
    if (inv.id) ids.push(inv.id);
    const row = inv.id ? await db.companyInvoice.findUnique({ where: { id: inv.id }, include: { lines: true } }) : null;
    ok(r.ok && row.currency === "EUR" && row.exchangeRate === 1.17 && row.netAmount === 1000 && row.vatAmount === 200, "€1,170 net at 1.17 is kept as £1,000 net, £200 VAT");
    const pdf = await json(await a(`/api/invoices/${inv.id}/pdf`));
    ok(pdf.currency === "EUR" && pdf.exchangeRate === 1.17 && pdf.netAmount === 1000, "the PDF gets the currency and rate (and pounds for the VAT line)");
    // Saving it again with the same euro prices, once emailed, isn't a change (no reason asked)
    await db.companyInvoice.update({ where: { id: inv.id }, data: { sentAt: new Date(), number: `ZZE${tag}`, status: "sent" } });
    r = await a(`/api/invoices/${inv.id}`, { method: "PUT", body: JSON.stringify({ ...base, currency: "EUR", exchangeRate: 1.17, foreignPrices: true, lines: [{ description: "ZZ set build", quantity: 2, unitPrice: fromGbp(row.lines[0].unitPrice, 1.17), vatRate: 20 }], notes: "ZZ note" }) });
    ok(r.status === 200, "saving the same euro prices again isn't a change");
    r = await a(`/api/invoices/${inv.id}`, { method: "PUT", body: JSON.stringify({ currency: "EUR", exchangeRate: 1.2 }) });
    ok(r.status === 409 && (await json(r)).needsReason, "changing the rate after it's emailed asks why");
    // A purchase invoice stays in pounds
    r = await a("/api/invoices", { method: "POST", body: JSON.stringify({ type: "purchase", party: `ZZ Supplier ${tag}`, description: "ZZ", netAmount: 50, vatAmount: 10, currency: "EUR", exchangeRate: 1.17, foreignPrices: true }) });
    const p = await json(r);
    if (p.id) ids.push(p.id);
    const prow = p.id ? await db.companyInvoice.findUnique({ where: { id: p.id } }) : null;
    ok(prow?.currency === "GBP" && prow.netAmount === 50, "purchase invoices stay in pounds");
  } finally {
    await db.invoiceHistory.deleteMany({ where: { invoiceId: { in: ids } } }).catch(() => {});
    await db.sageAdjustment.deleteMany({ where: { invoiceId: { in: ids } } }).catch(() => {});
    await db.companyInvoiceLine.deleteMany({ where: { invoiceId: { in: ids } } }).catch(() => {});
    await db.companyInvoice.deleteMany({ where: { id: { in: ids } } }).catch(() => {});
  }
});
