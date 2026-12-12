import crypto from "crypto";
import { run } from "./lib.mjs";
import { invoiceRows, SAGE_DEFAULTS } from "../lib/sageCore.ts";
import { londonNoon } from "../lib/wiseCore.ts";
import { catchUpRecurring } from "../lib/recurringRun.ts";

// Round 5 audit, step 3 (13 Dec 2026): figures right every time. Payments recorded once however often
// they're clicked, Wise lines and payment runs agreeing, VAT to Sage per rate, repeating invoices keeping
// their day, the VAT summary matching Sage, London dates, closed books everywhere, one credit per invoice.
// ZZ records dated 2099 (or 2019 for the closed books), all removed at the end.
export default () => run("figures-right", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const json = r => r.json().catch(() => ({}));
  const tag = crypto.randomBytes(3).toString("hex");
  const S = SAGE_DEFAULTS;

  // ── VAT to Sage per rate (R27) ─────────────────────────────────────────────
  const base = { type: "sales", kind: "invoice", account: "ZZ", date: "2099-06-01", reference: "ZZ1", details: "ZZ" };
  const mix = invoiceRows({ ...base, net: 150, vat: 20, lines: [{ quantity: 1, unitPrice: 100, vatRate: 20, nominalCode: "4000" }, { quantity: 1, unitPrice: 50, vatRate: 0, nominalCode: "4000" }] }, S);
  ok(mix.length === 2 && mix.find(r => r.taxCode === "T0")?.tax === 0 && mix.find(r => r.taxCode === "T1")?.tax === 20, "a 20% line and a zero-rated line: the zero-rated row has no VAT");
  const penny = invoiceRows({ ...base, net: 20.03, vat: 2.01, lines: [{ quantity: 1, unitPrice: 10.02, vatRate: 20, nominalCode: "4000" }, { quantity: 1, unitPrice: 10.01, vatRate: 0, nominalCode: "4001" }] }, S);
  ok(penny.every(r => r.tax >= 0) && Math.abs(penny.reduce((t, r) => t + r.tax, 0) - 2.01) < 0.001 && penny.find(r => r.taxCode === "T0").tax === 0, "a rounding penny goes on the VAT row, never a negative on the zero-rated one");
  ok(invoiceRows({ ...base, net: 100, vat: 5, lines: [{ quantity: 1, unitPrice: 100, vatRate: 5 }] }, S)[0].taxCode === "T5", "a 5% invoice goes as the reduced rate (T5)");
  ok(invoiceRows({ ...base, net: 100, vat: 0, lines: [{ quantity: 1, unitPrice: 100, vatRate: -1 }] }, S)[0].taxCode === "T2", "an exempt invoice goes as exempt (T2), not zero rated");
  const three = invoiceRows({ ...base, net: 300, vat: 25, lines: [{ quantity: 1, unitPrice: 100, vatRate: 20 }, { quantity: 1, unitPrice: 100, vatRate: 5 }, { quantity: 1, unitPrice: 100, vatRate: -1 }] }, S);
  ok(three.map(r => `${r.taxCode}:${r.tax}`).sort().join() === "T1:20,T2:0,T5:5", "20%, 5% and exempt lines each get their own code and VAT");

  // ── London dates (R34) ───────────────────────────────────────────────────
  ok(londonNoon("2027-06-30T23:30:00Z").toISOString() === "2027-07-01T12:00:00.000Z", "a payment at 00:30 on 1 July (summer time) is dated 1 July");
  ok(londonNoon("2027-01-15T23:30:00Z").toISOString() === "2027-01-15T12:00:00.000Z", "in winter London is UTC, so the day stays");

  // ── Repeating invoices keep their day (R32) ───────────────────────────────
  const rec = { id: 1, every: "month", nextDate: new Date("2027-01-31T00:00:00Z"), dayOfMonth: 31, endDate: null, entityId: null, description: "ZZ", client: { name: "ZZ" } };
  const fake = { recurringInvoice: {
    findMany: async () => [{ ...rec }],
    updateMany: async a => { if (a.where.nextDate.getTime() !== rec.nextDate.getTime()) return { count: 0 }; rec.nextDate = a.data.nextDate; return { count: 1 }; },
    update: async () => ({}),
  } };
  const made = [];
  await catchUpRecurring(fake, new Date("2027-04-01T00:00:00Z"), async (_id, on) => { made.push(on.toISOString().slice(0, 10)); return made.length; });
  ok(made.join() === "2027-01-31,2027-02-28,2027-03-31" && rec.nextDate.toISOString().slice(0, 10) === "2027-04-30", "a monthly invoice on the 31st goes 31 Jan, 28 Feb, then back to 31 Mar and 30 Apr");

  // ── Through the Hub ───────────────────────────────────────────────────────
  const [, , member, admin] = users;
  const a = await login(admin.email);
  const inv = [], lines = [], runs = [], exps = [];
  const permsBefore = (await db.user.findUnique({ where: { id: member.id }, select: { permissions: true } })).permissions;
  const closedBefore = await db.setting.findUnique({ where: { key: "finance.closedUpTo" } });
  const day = new Date("2099-06-10T12:00:00Z");
  const mkInv = d => db.companyInvoice.create({ data: { type: "sales", party: `ZZ Example Client ${tag}`, description: "zz figures", issueDate: day, status: "sent", netAmount: 100, vatAmount: 20, ...d } }).then(x => { inv.push(x.id); return x; });
  try {
    // Two clicks at once record one payment (R25)
    const i1 = await mkInv({ number: `ZZF1${tag}` });
    const pay = () => a(`/api/invoices/${i1.id}/payments`, { method: "POST", body: JSON.stringify({ amount: 120 }) });
    const rs = await Promise.all([pay(), pay()]);
    const st = rs.map(r => r.status).sort().join();
    ok(st === "201,409" && (await db.invoicePayment.count({ where: { invoiceId: i1.id } })) === 1, "two clicks on Record payment at once record it once");
    const i2 = await mkInv({ number: `ZZF2${tag}` });
    const wo = () => a(`/api/invoices/${i2.id}/write-off`, { method: "POST", body: JSON.stringify({ reason: "ZZ gone bust" }) });
    await Promise.all([wo(), wo()]);
    ok((await db.invoicePayment.count({ where: { invoiceId: i2.id, kind: "write_off" } })) === 1, "two clicks on Write off at once write it off once (bad-debt VAT claimed once)");
    // Matching a Wise line twice at once (R25), then taking the payment off (R30)
    const i3 = await mkInv({ number: `ZZF3${tag}` });
    const l1 = await db.bankLine.create({ data: { externalId: `ZZF-${tag}-1`, currency: "GBP", date: day, amount: 120, direction: "in", source: "wise" } }); lines.push(l1.id);
    const match = () => a(`/api/finance/bank/${l1.id}`, { method: "PUT", body: JSON.stringify({ action: "match", invoiceId: i3.id }) });
    await Promise.all([match(), match()]);
    const ps = await db.invoicePayment.findMany({ where: { invoiceId: i3.id } });
    ok(ps.length === 1 && (await db.bankLine.findUnique({ where: { id: l1.id } })).status === "matched", "two clicks on Match at once record the payment once");
    const off = await a(`/api/invoices/${i3.id}/payments/${ps[0].id}`, { method: "DELETE", body: "{}" });
    const l1After = await db.bankLine.findUnique({ where: { id: l1.id } });
    ok(off.status === 200 && l1After.status === "new" && !l1After.paymentId, "taking the payment off puts its Wise line back to match again");
    // Marking paid with a refused save leaves no payment behind (R29)
    const i4 = await mkInv({ number: `ZZF4${tag}` });
    await a(`/api/invoices/${i4.id}`, { method: "PUT", body: JSON.stringify({ status: "paid", description: "" }) });
    ok((await db.invoicePayment.count({ where: { invoiceId: i4.id } })) === 0, "a save refused for a blank description records no payment");
    const mark = () => a(`/api/invoices/${i4.id}`, { method: "PUT", body: JSON.stringify({ status: "paid" }) });
    await Promise.all([mark(), mark()]);
    ok((await db.invoicePayment.count({ where: { invoiceId: i4.id } })) === 1, "marking it paid twice at once records one payment");

    // Part-paid by a payment run, then the Wise line (R28)
    const bill = await db.companyInvoice.create({ data: { type: "purchase", party: `ZZ Example Supplier ${tag}`, description: "zz figures", issueDate: day, status: "received", netAmount: 1000, vatAmount: 0, reference: `ZZB${tag}` } }); inv.push(bill.id);
    const runPay = await db.invoicePayment.create({ data: { invoiceId: bill.id, amount: 400, paidOn: day, method: "bank", note: "Payment run ZZ" } });
    await db.companyInvoice.update({ where: { id: bill.id }, data: { paidAmount: 400 } });
    const pr = await db.paymentRun.create({ data: { number: 900000 + Math.floor(Math.random() * 99999), payOn: day, status: "paid", items: { create: [{ invoiceId: bill.id, amount: 400, paymentId: runPay.id }] } } }); runs.push(pr.id);
    const l2 = await db.bankLine.create({ data: { externalId: `ZZF-${tag}-2`, currency: "GBP", date: day, amount: 400, direction: "out", source: "wise" } }); lines.push(l2.id);
    const m2 = await a(`/api/finance/bank/${l2.id}`, { method: "PUT", body: JSON.stringify({ action: "match", invoiceId: bill.id }) });
    const billNow = await db.companyInvoice.findUnique({ where: { id: bill.id }, select: { paidAmount: true } });
    ok(m2.status === 200 && billNow.paidAmount === 400 && (await db.bankLine.findUnique({ where: { id: l2.id } })).paymentId === runPay.id, "the Wise line for a run's part payment is ticked off against it, not paid again");
    await a(`/api/finance/bank/${l2.id}`, { method: "PUT", body: JSON.stringify({ action: "undo" }) });
    ok(!!(await db.invoicePayment.findUnique({ where: { id: runPay.id } })), "undoing that line keeps the run's payment");

    // One credit per invoice (R36)
    const i5 = await mkInv({ number: `ZZF5${tag}` });
    const cr = () => a(`/api/invoices/${i5.id}/credit`, { method: "POST", body: JSON.stringify({ reason: "ZZ" }) });
    await Promise.all([cr(), cr()]);
    const drafts = await db.companyInvoice.findMany({ where: { creditForId: i5.id } });
    drafts.forEach(d => inv.push(d.id));
    const issued = await Promise.all(drafts.map(d => a(`/api/invoices/${d.id}/issue`, { method: "POST", body: "{}" })));
    const numbered = await db.companyInvoice.count({ where: { creditForId: i5.id, number: { not: null } } });
    ok(numbered === 1 && (drafts.length === 1 || issued.some(r => r.status === 409)), "two full credits raised at once: only one can be issued");

    // The VAT summary matches the Sage export (R33)
    const waiting = await db.companyInvoice.create({ data: { type: "purchase", party: `ZZ Example Supplier ${tag}`, description: "zz figures", issueDate: new Date("2099-08-10T12:00:00Z"), status: "received", netAmount: 5000, vatAmount: 1000, approval: "pending" } }); inv.push(waiting.id);
    const vat = await json(await a("/api/finance/vat?from=2099-08-01&to=2099-08-31"));
    ok(vat.counts?.awaitingApproval >= 1 && vat.awaitingApprovalVat >= 1000 && !(vat.boxes?.box4 >= 1000), "a supplier invoice waiting for approval isn't in box 4, and is shown apart");

    // Closed books everywhere (R31)
    await db.setting.upsert({ where: { key: "finance.closedUpTo" }, create: { key: "finance.closedUpTo", value: "2020-01-31" }, update: { value: "2020-01-31" } });
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions", "finance"], allProductions: true }) } });
    const m = await login(member.email);
    const old = await mkInv({ number: `ZZF6${tag}`, issueDate: new Date("2019-06-01T12:00:00Z") });
    ok((await m("/api/finance/money-owed/paid", { method: "POST", body: JSON.stringify({ key: `inv:${old.id}`, date: "2019-06-02" }) })).status === 403, "Money owed won't take a payment dated in the closed books");
    ok((await m("/api/finance/payment-runs", { method: "POST", body: JSON.stringify({ payOn: "2019-06-02", entityId: 1, items: [] }) })).status === 403, "nor a payment run paying on a closed day");
    const e1 = await db.productionExpense.create({ data: { description: `ZZ figures ${tag}`, netAmount: 10, vatAmount: 2, date: new Date("2019-06-01T12:00:00Z"), status: "approved" } }); exps.push(e1.id);
    ok((await m(`/api/expenses/${e1.id}`, { method: "PUT", body: JSON.stringify({ status: "paid" }) })).status === 403 && (await m(`/api/expenses/${e1.id}`, { method: "DELETE" })).status === 403, "an expense in the closed books can't be paid or deleted by Finance");
    const sx = await db.sageExport.create({ data: { rows: 0, invoices: 0, payments: 0, summary: "{}", csv: "" } });
    const e2 = await db.productionExpense.create({ data: { description: `ZZ figures ${tag}`, netAmount: 10, vatAmount: 2, date: day, status: "paid", sageExportId: sx.id } }); exps.push(e2.id);
    ok((await a(`/api/expenses/${e2.id}`, { method: "DELETE" })).status === 409, "an expense that's gone to Sage can't be deleted, even by an admin");
    await db.productionExpense.deleteMany({ where: { id: e2.id } });
    await db.sageExport.delete({ where: { id: sx.id } });
  } finally {
    await db.user.update({ where: { id: member.id }, data: { permissions: permsBefore } });
    if (closedBefore) await db.setting.update({ where: { key: "finance.closedUpTo" }, data: { value: closedBefore.value } });
    else await db.setting.deleteMany({ where: { key: "finance.closedUpTo" } });
    if (exps.length) await db.productionExpense.deleteMany({ where: { id: { in: exps } } });
    if (lines.length) await db.bankLine.deleteMany({ where: { id: { in: lines } } });
    if (runs.length) { await db.paymentRunItem.deleteMany({ where: { runId: { in: runs } } }).catch(() => {}); await db.paymentRun.deleteMany({ where: { id: { in: runs } } }); }
    const all = await db.companyInvoice.findMany({ where: { OR: [{ id: { in: inv } }, { creditForId: { in: inv } }] }, select: { id: true } });
    const ids = all.map(x => x.id);
    if (ids.length) {
      await db.invoicePayment.deleteMany({ where: { invoiceId: { in: ids } } });
      await db.invoiceEvent?.deleteMany?.({ where: { invoiceId: { in: ids } } }).catch?.(() => {});
      await db.sageAdjustment.deleteMany({ where: { invoiceId: { in: ids } } });
      await db.companyInvoiceLine.deleteMany({ where: { invoiceId: { in: ids } } });
      await db.companyInvoice.updateMany({ where: { id: { in: ids } }, data: { creditForId: null } });
      await db.companyInvoice.deleteMany({ where: { id: { in: ids } } });
    }
  }
});
