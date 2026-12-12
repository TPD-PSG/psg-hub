import crypto from "crypto";
import { run } from "./lib.mjs";
import { adjustmentRows, reversalRows, inClosedPeriod } from "../lib/sageCore.ts";

// Changing invoices after they've gone out (13 Dec 2026, Toby: "we sometimes do need to edit invoices",
// and Sage updated on the next export). Editing stays open, but needs a reason once emailed or in Sage;
// Sage gets the difference (ADJ) or a reversal (VOID); the closed books are admins only. Nothing is
// exported or emailed: the test marks its own invoices as in Sage. Made-up ZZ client, removed at the end.
export default () => run("sage-corrections", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const D = new Date("2026-11-03"), T = new Date("2026-12-13");
  const row = (o) => ({ type: "SI", account: "ZZACC", nominal: "4000", date: D, reference: "3140", details: "x", net: 1000, taxCode: "T1", tax: 200, ...o });
  const o = { reference: "3140 ADJ", details: "Correction to 3140", date: T };

  // ── The rules ──────────────────────────────────────────────────────────
  let r = adjustmentRows([row()], [row({ net: 1200, tax: 240 })], o);
  ok(r.length === 1 && r[0].type === "SI" && r[0].net === 200 && r[0].tax === 40 && r[0].reference === "3140 ADJ", "£1,000 → £1,200: one £200 + VAT invoice marked ADJ");
  r = adjustmentRows([row()], [row({ net: 900, tax: 180 })], o);
  ok(r.length === 1 && r[0].type === "SC" && r[0].net === 100 && r[0].tax === 20, "£1,000 → £900: a £100 + VAT credit");
  ok(adjustmentRows([row()], [row({ details: "new wording" })], o).length === 0, "a change Sage doesn't hold (the wording) sends nothing");
  r = adjustmentRows([row()], [row({ net: 600, tax: 120 }), row({ nominal: "4007", net: 400, tax: 80 })], o);
  ok(r.length === 2 && r.some(x => x.type === "SC" && x.nominal === "4000" && x.net === 400) && r.some(x => x.type === "SI" && x.nominal === "4007" && x.net === 400), "£400 moved to another nominal code: a credit on one, an invoice on the other");
  r = adjustmentRows([row({ tax: 0, taxCode: "T1" })], [row({ tax: 200 })], o);
  ok(r.length === 1 && r[0].net === 0 && r[0].tax === 200 && r[0].type === "SI", "VAT added: an entry for the VAT alone");
  r = adjustmentRows([row()], [row({ account: "ZZNEW" })], o);
  ok(r.length === 2 && r[0].type === "SC" && r[0].account === "ZZACC" && r[0].net === 1000 && r[1].type === "SI" && r[1].account === "ZZNEW", "another client: the old one reversed, the invoice in again on the new client");
  r = adjustmentRows([row({ type: "PI", nominal: "5000" })], [row({ type: "PI", nominal: "5000", net: 1100, tax: 220 })], o);
  ok(r.length === 1 && r[0].type === "PI" && r[0].net === 100, "a supplier invoice up by £100: a purchase invoice for the difference");
  ok(reversalRows([row()], { ...o, reference: "3140 VOID" })[0].type === "SC", "voided: reversed with a credit");
  ok(inClosedPeriod("2026-09-30", "2026-09-30") && !inClosedPeriod("2026-10-01", "2026-09-30") && !inClosedPeriod("2026-01-01", null), "the closed books include their last day");

  // ── On real invoices ───────────────────────────────────────────────────
  const a = await login(admin.email);
  const json = res => res.json().catch(() => ({}));
  const send = (who, path, method, body) => who(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const tag = crypto.randomBytes(3).toString("hex");
  const made = { client: null, invoices: [], exp: null };
  const closedWas = (await db.setting.findUnique({ where: { key: "finance.closedUpTo" } }))?.value ?? null;
  const permsWas = (await db.user.findUnique({ where: { id: member.id } })).permissions;
  try {
    const c = await db.client.create({ data: { name: `ZZ Example Sage Client ${tag}`, type: "promoter", accountRef: `ZZ${tag}`.toUpperCase().slice(0, 8) } });
    made.client = c.id;
    const exp = await db.sageExport.create({ data: { rows: 0, invoices: 0, payments: 0, summary: "{}", csv: "" } });
    made.exp = exp.id;
    const mk = (n, extra = {}) => db.companyInvoice.create({ data: { type: "sales", status: "sent", number: `ZZ${tag}${n}`, party: c.name, clientId: c.id, description: "ZZ Example job", netAmount: 1000, vatAmount: 200, issueDate: new Date("2026-11-03"), sageExportId: exp.id, ...extra } });
    const i1 = await mk(1, { sentAt: new Date("2026-11-03"), sentTo: "accounts@example.test" });
    made.invoices.push(i1.id);

    let res = await send(a, `/api/invoices/${i1.id}`, "PUT", { netAmount: 1200, vatAmount: 240 });
    let j = await json(res);
    ok(res.status === 409 && j.needsReason && /emailed to the client and sent to Sage/.test(j.error), "changing the money on an emailed invoice that's in Sage asks why first");
    ok((await send(a, `/api/invoices/${i1.id}`, "PUT", { notes: "just a note" })).status === 200, "a note can still be changed without a reason");
    res = await send(a, `/api/invoices/${i1.id}`, "PUT", { netAmount: 1200, vatAmount: 240, reason: "ZZ extra day agreed" });
    ok(res.status === 200, "with a reason it saves (editing stays open)");
    const adj = await db.sageAdjustment.findMany({ where: { invoiceId: i1.id } });
    const rows = JSON.parse(adj[0]?.rows ?? "[]");
    ok(adj.length === 1 && adj[0].kind === "rows" && rows.length === 1 && rows[0].type === "SI" && rows[0].net === 200 && rows[0].tax === 40 && rows[0].reference === `ZZ${tag}1 ADJ`, "Sage gets the £200 + VAT difference in the next export, marked ADJ");
    const after = await db.companyInvoice.findUnique({ where: { id: i1.id } });
    ok(!!after.changedSinceSentAt, "it shows as changed since it was emailed");
    const hist = await db.invoiceHistory.findMany({ where: { invoiceId: i1.id, action: "edited" } });
    ok(hist.some(h => /ZZ extra day agreed/.test(h.detail ?? "")), "the reason goes in its history");
    const sage = await json(await a("/api/finance/sage"));
    ok(sage.corrections?.some(x => x.invoiceId === i1.id), "the Sage page shows the correction waiting to go");

    // Voided after Sage: reversed in full
    const i2 = await mk(2);
    made.invoices.push(i2.id);
    res = await send(a, `/api/invoices/${i2.id}/void`, "POST", { reason: "ZZ raised in error" });
    const v = await db.sageAdjustment.findFirst({ where: { invoiceId: i2.id } });
    const vr = JSON.parse(v?.rows ?? "[]");
    ok(res.status === 200 && vr.length === 1 && vr[0].type === "SC" && vr[0].net === 1000 && vr[0].reference === `ZZ${tag}2 VOID`, "voided after it went to Sage: the next export reverses it in full");

    // A payment already in Sage
    const i3 = await mk(3);
    made.invoices.push(i3.id);
    const p = await db.invoicePayment.create({ data: { invoiceId: i3.id, amount: 100, paidOn: new Date("2026-11-20"), sageExportId: exp.id } });
    res = await send(a, `/api/invoices/${i3.id}/payments/${p.id}`, "DELETE");
    ok(res.status === 409 && (await json(res)).needsReason, "taking off a payment that's in Sage asks why");
    res = await send(a, `/api/invoices/${i3.id}/payments/${p.id}`, "DELETE", { reason: "ZZ wrong invoice" });
    const fix = await db.sageAdjustment.findFirst({ where: { invoiceId: i3.id, kind: "manual" } });
    ok(res.status === 200 && fix && /remove or reverse it in Sage/.test(fix.note), "…and it goes on the list to fix by hand in Sage");
    ok((await send(a, `/api/finance/sage/adjustments/${fix.id}`, "PUT", { done: true })).status === 200 && !!(await db.sageAdjustment.findUnique({ where: { id: fix.id } })).doneAt, "ticked off once done in Sage");

    // Closed books
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions", "finance"], allProductions: false }) } });
    const m = await login(member.email);
    ok((await send(m, "/api/finance/closed-books", "PUT", { date: "2026-11-30" })).status === 403, "only an admin can close the books");
    ok((await send(a, "/api/finance/closed-books", "PUT", { date: "2026-11-30" })).status === 200, "an admin closes the books");
    const i4 = await mk(4, { sageExportId: null });
    made.invoices.push(i4.id);
    res = await send(m, `/api/invoices/${i4.id}`, "PUT", { netAmount: 500, vatAmount: 100 });
    ok(res.status === 403 && /closed up to/.test((await json(res)).error ?? ""), "Finance staff can't change an invoice dated in the closed books");
    ok((await send(m, `/api/invoices/${i4.id}/payments`, "POST", { amount: 10, paidOn: "2026-11-15" })).status === 403, "…or add a payment dated in them");
    res = await send(a, `/api/invoices/${i4.id}`, "PUT", { netAmount: 500, vatAmount: 100 });
    ok(res.status === 409 && (await json(res)).needsReason, "an admin can, with a reason");
    ok((await send(a, `/api/invoices/${i4.id}`, "PUT", { netAmount: 500, vatAmount: 100, reason: "ZZ year-end fix" })).status === 200, "…and it saves");
  } finally {
    if (closedWas) await db.setting.upsert({ where: { key: "finance.closedUpTo" }, create: { key: "finance.closedUpTo", value: closedWas }, update: { value: closedWas } }).catch(() => {});
    else await db.setting.deleteMany({ where: { key: { in: ["finance.closedUpTo", "finance.closedUpTo.by"] } } }).catch(() => {});
    await db.user.update({ where: { id: member.id }, data: { permissions: permsWas } }).catch(() => {});
    await db.sageAdjustment.deleteMany({ where: { invoiceId: { in: made.invoices } } }).catch(() => {});
    await db.invoicePayment.deleteMany({ where: { invoiceId: { in: made.invoices } } }).catch(() => {});
    await db.invoiceHistory.deleteMany({ where: { invoiceId: { in: made.invoices } } }).catch(() => {});
    await db.companyInvoice.deleteMany({ where: { id: { in: made.invoices } } }).catch(() => {});
    if (made.exp) await db.sageExport.delete({ where: { id: made.exp } }).catch(() => {});
    if (made.client) await db.client.delete({ where: { id: made.client } }).catch(() => {});
  }
});
