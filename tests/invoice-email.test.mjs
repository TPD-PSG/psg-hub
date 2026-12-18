import crypto from "crypto";
import { run } from "./lib.mjs";
import { isBounce, numbersInSubject, bounceReason, markBounced } from "../lib/invoiceBounce.ts";
import { andList, greeting, invoiceEmail, financeSignatureHtml, invoiceEmailHtml } from "../lib/invoiceEmail.ts";

// The invoice email (12 Dec 2026, Toby): "Good morning/afternoon, Please see attached invoices 3140 and
// 3144 for payment. Thank you." with the Finance signature; a client's invoices go in one email; the crew
// expenses sheets go with them. Nothing is emailed. Made-up ZZ client, crew and job, removed at the end.
export default () => run("invoice-email", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  ok(greeting(new Date("2026-12-12T09:30:00Z")) === "Good morning" && greeting(new Date("2026-06-12T11:30:00Z")) === "Good afternoon", "Good morning before noon in London, Good afternoon after (summer time too)");
  ok(andList(["3140"]) === "3140" && andList(["3140", "3144"]) === "3140 and 3144" && andList(["1", "2", "3"]) === "1, 2 and 3", "invoice numbers read as a list");
  const two = invoiceEmail([{ number: "3140", credit: false }, { number: "3144", credit: false }], "Production Solutions Group", new Date("2026-12-12T15:00:00Z"));
  ok(two.body === "Good afternoon,\n\nPlease see attached invoices 3140 and 3144 for payment.\n\nThank you." && two.subject === "Invoices 3140 and 3144 from Production Solutions Group", "two invoices: one email, as Finance write it");
  const sig = financeSignatureHtml("finance@example.test");
  ok(/Kind regards/.test(sig) && /Finance/.test(sig) && /psg-logo-navy\.png/.test(sig) && /20 7362 9000/.test(sig) && /finance@example\.test/.test(sig) && /company no\. 15942797/.test(sig) && /Also from PSG/.test(sig) && /intended only for the addressee/.test(sig), "the new PSG Finance signature (18 Dec 2026): logo, phone, email, website, sister companies, registered details and the notice");
  const tws = financeSignatureHtml("finance@example.test", "tws", "The Workshop Stoke Ltd. Company no. 1.");
  ok(/tws-logo\.png/.test(tws) && /twsfinance@workshop-stoke\.co\.uk/.test(tws) && /A PRODUCTION SOLUTIONS GROUP COMPANY/.test(tws) && /The Workshop Stoke Ltd/.test(tws) && !/15942797/.test(tws) && !/Also from PSG/.test(tws), "the TWS Finance signature: TWS logo, twsfinance@, its own registered details, never PSG's");
  ok(!/\[TWS/.test(financeSignatureHtml(null, "tws")) && !/15942797/.test(financeSignatureHtml(null, "tws")), "with no TWS registered details, that line is left out (no placeholder)");
  ok(/^<div style="font-family:Montserrat/.test(invoiceEmailHtml("<p>x</p>")), "the email is in Montserrat, like the new Outlook signatures");
  // Bounces (12 Dec 2026)
  ok(isBounce({ subject: "Undeliverable: Invoice 3140 from Production Solutions Group", fromAddress: "postmaster@example.test" }) && !isBounce({ subject: "Invoice INV-2201 from ZZ Lamps", fromAddress: "accounts@example.test" }) && !isBounce({ subject: "RE: Invoice 3140 from Production Solutions Group", fromAddress: "client@example.test" }), "a bounce is told apart from a supplier's invoice or a client's reply");
  ok(numbersInSubject("Undeliverable: Invoices 3140, 3141 and 3144 from Production Solutions Group").join() === "3140,3141,3144" && numbersInSubject("Undeliverable: Invoice 3140 and credit note 88 from PSG").join() === "3140,88", "the invoice numbers are read from the bounced subject");
  ok(/To nobody@example\.test/.test(bounceReason("Your message to nobody@example.test couldn't be delivered. nobody wasn't found at example.test.")), "the bounce says which address failed");
  const a = await login(users[3].email);
  const json = r => r.json().catch(() => ({}));
  const tag = crypto.randomBytes(3).toString("hex");
  const made = { client: null, invoices: [], crew: null, other: null };
  try {
    const c = await db.client.create({ data: { name: `ZZ Example Email Client ${tag}`, type: "promoter", billingEmail: "accounts@example.test" } });
    made.client = c.id;
    const inv = n => db.companyInvoice.create({ data: { type: "sales", status: "sent", number: `ZZ${tag}${n}`, party: c.name, description: "ZZ", clientId: c.id, netAmount: 100, vatAmount: 20, issueDate: new Date() } });
    const i1 = await inv(1), i2 = await inv(2);
    made.invoices.push(i1.id, i2.id);
    const d = await json(await a(`/api/invoices/send-together?ids=${i1.id},${i2.id}`));
    ok(d.to === "accounts@example.test" && d.body?.includes(`invoices ZZ${tag}1 and ZZ${tag}2 for payment`), "Send several: a client's invoices drafted as one email");
    const other = await db.client.create({ data: { name: `ZZ Example Other ${tag}`, type: "promoter" } });
    made.other = other.id;
    const i3 = await db.companyInvoice.create({ data: { type: "sales", status: "sent", number: `ZZ${tag}3`, party: other.name, description: "ZZ", clientId: other.id, netAmount: 1, vatAmount: 0, issueDate: new Date() } });
    made.invoices.push(i3.id);
    ok((await a(`/api/invoices/send-together?ids=${i1.id},${i3.id}`)).status === 400, "two clients' invoices can't go in one email");
    // A recharge invoice's claims come back as its expenses sheet
    const crew = await db.crew.create({ data: { name: `ZZ Example Sheet Person ${tag}`, discipline: "ZZ Rigger", workerType: "crew" } });
    made.crew = crew.id;
    await db.crewExpense.create({ data: { crewId: crew.id, kind: "other", description: "ZZ Parking", amount: 12.5, status: "approved", source: "staff", salesInvoiceId: i1.id } });
    const s = await json(await a(`/api/invoices/${i1.id}/send`));
    ok(s.sheets?.length === 1 && s.sheets[0].items.length === 1 && s.sheets[0].items[0].amount === 12.5 && typeof s.rechargePct === "number", "the invoice's crew expenses sheet comes with the email, to attach");
    const bad = await a(`/api/invoices/${i1.id}/send`, { method: "POST", body: JSON.stringify({ to: "a@example.test", subject: "s", body: "b", pdf: Buffer.from("%PDF-" + "x".repeat(200)).toString("base64"), sheets: [{ name: "evil.exe", pdf: "AAAA" }] }) });
    ok(bad.status === 400, "only real expenses sheet PDFs are attached");
    const badCc = await a(`/api/invoices/${i1.id}/send`, { method: "POST", body: JSON.stringify({ to: "a@example.test", cc: "not an address", subject: "s", body: "b", pdf: Buffer.from("%PDF-" + "x".repeat(200)).toString("base64") }) });
    ok(badCc.status === 400, "a wrong CC address is turned down before anything is sent");
    ok(Array.isArray(s.ccSuggest), "the PM is offered to copy in, not added");
    // A bounce marks the invoice and is cleared by sending again
    await db.companyInvoice.update({ where: { id: i2.id }, data: { sentAt: new Date(Date.now() - 3600e3), sentTo: "accounts@example.test" } });
    const n = (await markBounced(db, { subject: `Undeliverable: Invoice ZZ${tag}2 from Production Solutions Group`, text: "Your message to accounts@example.test couldn't be delivered.", receivedAt: new Date() })).invs.length;
    const b2 = await db.companyInvoice.findUnique({ where: { id: i2.id } });
    ok(n === 1 && b2.bouncedAt && /accounts@example\.test/.test(b2.bounceNote ?? ""), "a bounce in finance@ marks the invoice as didn't arrive, with the reason");
    ok((await markBounced(db, { subject: `Undeliverable: Invoice ZZ${tag}2 from Production Solutions Group`, text: "", receivedAt: new Date() })).invs.length === 0, "the same bounce isn't counted twice");
  } finally {
    await db.notification.deleteMany({ where: { kind: "invoice_bounced", title: { contains: tag } } }).catch(() => {});
    await db.invoiceHistory.deleteMany({ where: { invoiceId: { in: made.invoices } } }).catch(() => {});
    if (made.crew) { await db.crewExpense.deleteMany({ where: { crewId: made.crew } }).catch(() => {}); await db.crew.delete({ where: { id: made.crew } }).catch(() => {}); }
    await db.companyInvoice.deleteMany({ where: { id: { in: made.invoices } } }).catch(() => {});
    await db.client.deleteMany({ where: { id: { in: [made.client, made.other].filter(Boolean) } } }).catch(() => {});
  }
});
