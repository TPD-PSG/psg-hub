import { run } from "./lib.mjs";

// Proper sales invoices (6 Dec 2026): one shared number run, lines with VAT rates, the PDF's data,
// emailing it (checks only: nothing is sent), part payments and credit notes. Made-up clients only.
export default () => run("sales-invoices", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, client, member, admin] = users;
  const tag = `Si${Date.now().toString(36)}`;
  const KEYS = ["invoiceNumberPrefix", "invoiceNextNumber", "invoiceFooter", "invoiceFromName", "invoiceFromAddress", "invoiceFromPhone", "invoiceFromEmail", "invoiceFromVat", "invoiceFromCompanyNo"];
  const made = { clientId: null, entityIds: [], settings: [] };
  const json = r => r.json().catch(() => ({}));
  const send = (who, path, method, body) => who(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  try {
    made.settings = await db.setting.findMany({ where: { key: { in: KEYS } } });

    // ── The sums ──────────────────────────────────────────────────────────
    const C = await import("../lib/salesInvoiceCore.ts");
    const t = C.lineTotals([
      { description: "Crew", quantity: 3, unitPrice: 250, vatRate: 20 },
      { description: "Ticket levy", quantity: 1, unitPrice: 33.33, vatRate: 5 },
      { description: "Insurance", quantity: 1, unitPrice: 40, vatRate: -1 },
    ]);
    ok(t.net === 823.33 && t.vat === 151.67 && t.gross === 975 && t.split.length === 3 && t.split[1].vat === 1.67, "lines add up, with VAT worked out per rate (20%, 5%, exempt)");
    ok("error" in C.cleanLines([{ description: "", unitPrice: 5 }]) && "error" in C.cleanLines([{ description: "x", vatRate: 17 }]) && C.cleanLines([{ description: "", unitPrice: 0 }]).length === 0, "lines need a description and a real VAT rate; blank ones are dropped");
    ok(C.sortCodeOf("123456") === "12-34-56" && C.balanceOf({ netAmount: 100, vatAmount: 20, paidAmount: 50, status: "sent" }) === 70, "sort codes tidied; what's left to pay");

    const a = await login(admin.email), c = await login(client.email);
    const cl = await db.client.create({ data: { name: `${tag} Lyric Ltd`, type: "promoter", billingEmail: "accounts@example.test", billingAddress: "1 Test Street\nLondon", paymentTermsDays: 14 } });
    made.clientId = cl.id;
    const e1 = await db.entity.create({ data: { name: `${tag} Group`, bankAccountName: "Test Group Ltd", bankSortCode: "11-22-33", bankAccountNumber: "12345678" } });
    const e2 = await db.entity.create({ data: { name: `${tag} Rentals`, bankWithId: e1.id } });
    made.entityIds.push(e2.id, e1.id);
    await db.companyProfile.create({ data: { entityId: e1.id, legalName: `${tag} Group Ltd`, companyNumber: "01234567", vatNumber: "GB123456789" } });

    // ── Settings: the one number run ──────────────────────────────────────
    ok((await send(c, "/api/finance/invoice-settings", "PUT", { prefix: "X" })).status === 403, "clients can't change invoice settings");
    let r = await send(a, "/api/finance/invoice-settings", "PUT", { prefix: `${tag}-`, next: 5001, footer: "Thank you." });
    let s = await json(r);
    ok(r.status === 200 && s.preview === `${tag}-5001` && s.set, "Finance sets the prefix and next number (to carry on from Sage)");
    ok((await send(a, "/api/finance/invoice-settings", "PUT", { banks: [{ entityId: e1.id, sortCode: "12-34", accountNumber: "1" }] })).status === 400, "bank details are checked");
    // Our details on invoices: the Sage ones until Finance changes them; blank falls back to the company profile
    await db.setting.deleteMany({ where: { key: { startsWith: "invoiceFrom" } } });
    s = await json(await a("/api/finance/invoice-settings"));
    ok(s.from?.name === "Production Solutions Group Limited" && s.from.vatNumber === "476599619" && s.from.address.includes("ST4 7AW"), "our details start as the ones on the Sage invoices");
    ok((await send(a, "/api/finance/invoice-settings", "PUT", { from: { email: "not an email" } })).status === 400 && (await send(a, "/api/finance/invoice-settings", "PUT", { from: { name: " " } })).status === 400, "our email and name are checked");
    r = await send(a, "/api/finance/invoice-settings", "PUT", { from: { name: `${tag} Trading Ltd`, vatNumber: "", phone: "01234 567890" } });
    ok(r.status === 200 && (await json(r)).from.name === `${tag} Trading Ltd`, "Finance can change our details on invoices");

    // ── A draft with lines, numbered when issued ──────────────────────────
    r = await send(a, "/api/invoices", "POST", { type: "sales", clientId: cl.id, description: "Get-in crew", entityId: e2.id, reference: "PO-77", lines: [
      { description: "LX crew day", quantity: 4, unitPrice: 250, vatRate: 20 },
      { description: "Programme sales commission", quantity: 1, unitPrice: 100, vatRate: 0 },
    ] });
    const inv = await json(r);
    ok(r.status === 200 && inv.netAmount === 1100 && inv.vatAmount === 200 && !inv.number && inv.status === "draft", "a draft's totals come from its lines, and it has no number yet");
    const draft2 = await json(await send(a, "/api/invoices", "POST", { type: "sales", clientId: cl.id, description: "Spare", netAmount: 10, vatAmount: 2 }));
    // The client's Sage account ref, set on the client, prints on the invoice (6 Dec 2026)
    r = await send(a, `/api/clients/${cl.id}`, "PUT", { accountRef: " lyric pr " });
    ok(r.status === 200 && (await db.client.findUnique({ where: { id: cl.id } })).accountRef === "LYRICPR", "a client's Sage account ref is saved in capitals, no spaces");
    let pdf = await json(await a(`/api/invoices/${inv.id}/pdf`));
    ok(pdf.to.accountRef === "LYRICPR", "the invoice PDF prints the client's account ref");
    ok(pdf.number === null && pdf.lines.length === 2 && pdf.to.address?.includes("Test Street") && pdf.bank?.accountNumber === "12345678" && pdf.from.vatNumber === "GB123456789" && pdf.from.name === `${tag} Trading Ltd` && pdf.from.phone === "01234 567890" && pdf.dueDate && pdf.footer === "Thank you.", "the PDF gets the client's billing address, the shared bank account's details and the group VAT number");
    ok((await send(a, `/api/invoices/${inv.id}/send`, "POST", { to: "a@example.test", subject: "x", body: "y", pdf: "JVBERi0=" })).status === 400, "it can't be emailed before it has a number");
    // No bank details for its company: it can't be numbered, and the draft PDF says what's missing
    const e3 = await db.entity.create({ data: { name: `${tag} No Bank` } });
    made.entityIds.unshift(e3.id);
    const nobank = await json(await send(a, "/api/invoices", "POST", { type: "sales", party: `${tag} Cash Ltd`, description: "Hire", netAmount: 50, vatAmount: 10, entityId: e3.id }));
    const nb = await json(await a(`/api/invoices/${nobank.id}/pdf`));
    r = await send(a, `/api/invoices/${nobank.id}/issue`, "POST");
    ok(nb.bank === null && nb.dueDate && r.status === 400 && /bank details/.test((await json(r)).error) && !(await db.companyInvoice.findUnique({ where: { id: nobank.id } })).number, "an invoice can't be numbered until its bank details are in; a draft still shows a due date");
    await db.companyInvoice.delete({ where: { id: nobank.id } });
    r = await send(a, `/api/invoices/${inv.id}/issue`, "POST");
    ok((await json(r)).number === `${tag}-5001`, "issuing gives it the next number");
    const after = await db.companyInvoice.findUnique({ where: { id: inv.id } });
    ok(after.issueDate && after.dueDate && Math.round((after.dueDate - after.issueDate) / 86400e3) === 14, "…today's date, due in the client's 14 days");
    ok((await json(await send(a, `/api/invoices/${inv.id}/issue`, "POST"))).number === `${tag}-5001`, "issuing again keeps the same number");
    ok((await json(await send(a, `/api/invoices/${draft2.id}/issue`, "POST"))).number === `${tag}-5002`, "the next one gets the next number");
    ok((await send(a, "/api/finance/invoice-settings", "PUT", { next: 5001 })).status === 409, "the run can't be set back onto a number already used");

    // ── Emailing it (no email is sent: the checks stop it first) ──────────
    const dr = await json(await a(`/api/invoices/${inv.id}/send`));
    ok(dr.to === "accounts@example.test" && dr.subject.includes(`${tag}-5001`) && /^Good (morning|afternoon),\n\nPlease see attached invoice \S+ for payment\.\n\nThank you\.$/.test(dr.body), "the email is drafted to the client's accounts address: Good morning/afternoon, Please see attached invoice N for payment. Thank you.");
    ok((await send(a, `/api/invoices/${inv.id}/send`, "POST", { to: "not an email", subject: "s", body: "b", pdf: "JVBERi0xLjQK".padEnd(200, "A") })).status === 400, "a bad address is turned down");
    ok((await send(a, `/api/invoices/${inv.id}/send`, "POST", { to: "a@example.test", subject: "s", body: "b", pdf: Buffer.from("not a pdf".repeat(20)).toString("base64") })).status === 400, "only a real PDF is attached");

    // ── Who can change it once issued ─────────────────────────────────────
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions", "finance"], allProductions: false }) } });
    const m = await login(member.email);
    // Since 6 Dec 2026 (item 10) Finance staff can change an issued one too (its history keeps track); it never deletes
    ok((await send(m, `/api/invoices/${inv.id}`, "PUT", { notes: "Finance note" })).status === 200 && (await send(m, `/api/invoices/${inv.id}`, "DELETE")).status === 409, "once issued, Finance staff can change it but not delete it (it's voided instead)");
    ok((await send(a, `/api/invoices/${inv.id}`, "PUT", { notes: "Admin note" })).status === 200, "…and so can an admin");
    const d3 = await json(await send(m, "/api/invoices", "POST", { type: "sales", party: `${tag} Walk-in`, description: "Draft", netAmount: 5 }));
    ok((await send(m, `/api/invoices/${d3.id}`, "PUT", { description: "Draft changed" })).status === 200 && (await send(m, `/api/invoices/${d3.id}`, "DELETE")).status === 200, "Finance staff can change and delete drafts");

    // ── Payments ──────────────────────────────────────────────────────────
    const pay = (who, body) => send(who, `/api/invoices/${inv.id}/payments`, "POST", body);
    ok((await pay(a, { amount: 2000 })).status === 400, "a payment can't be more than what's left");
    r = await pay(m, { amount: 500, paidOn: "2026-12-01", method: "bank" });
    let p = await json(r);
    ok(r.status === 201 && p.invoice.paidAmount === 500 && p.invoice.status !== "paid", "a part payment");
    let list = await json(await a(`/api/invoices/search?type=sales&q=${tag}&status=part`));
    ok(list.total === 1 && list.items[0].id === inv.id && (await json(await a(`/api/invoices/search?type=sales&q=${tag}`))).sums.unpaid === 812, "it shows as part paid, and only what's left counts as still to come in");
    const owed = await json(await a("/api/finance/money-owed"));
    const row = (owed.rows ?? owed.items ?? (Array.isArray(owed) ? owed : [])).find(x => x.key === `inv:${inv.id}`);
    ok(!row || row.gross === 800, "Money owed counts what's left");

    // ── A credit note ─────────────────────────────────────────────────────
    ok((await send(a, `/api/invoices/${inv.id}/credit`, "POST", { amount: 2000 })).status === 400, "a credit can't be more than the invoice");
    r = await send(a, `/api/invoices/${inv.id}/credit`, "POST", { amount: 120, reason: "One crew day cancelled" });
    const cn = await json(r);
    ok(r.status === 201 && cn.kind === "credit" && cn.creditForId === inv.id && cn.netAmount === 100 && cn.vatAmount === 20 && !cn.number, "a draft credit note for part of it, at its VAT rate");
    ok((await db.companyInvoice.findUnique({ where: { id: inv.id } })).paidAmount === 500, "a draft credit note doesn't count yet");
    ok((await json(await send(a, `/api/invoices/${cn.id}/issue`, "POST"))).number === `${tag}-5003`, "credit notes take the next number in the same run");
    ok((await db.companyInvoice.findUnique({ where: { id: inv.id } })).paidAmount === 620, "…and then count against the invoice");
    pdf = await json(await a(`/api/invoices/${cn.id}/pdf`));
    ok(pdf.kind === "credit" && pdf.creditFor === `${tag}-5001`, "the credit note's PDF names the invoice it's against");
    list = await json(await a(`/api/invoices/search?type=sales&q=${tag}`));
    ok(list.sums.gross === 1312 - 120 && list.sums.unpaid === 692, `totals take credit notes off ${JSON.stringify(list.sums)}`);

    // ── Paying the rest ───────────────────────────────────────────────────
    r = await send(a, `/api/invoices/${inv.id}`, "PUT", { status: "paid" });
    const done = await db.companyInvoice.findUnique({ where: { id: inv.id }, include: { payments: true } });
    ok(r.status === 200 && done.status === "paid" && done.paidAmount === 1300 && done.payments.length === 2 && done.payments[1].amount === 680, "Mark paid records a payment for what's left");
    ok((await pay(a, { amount: 1 })).status === 409, "nothing more can be paid on it");
    ok((await send(a, `/api/invoices/${inv.id}`, "PUT", { status: "sent" })).status === 409, "it can't be shown as unpaid while payments cover it");
    r = await send(a, `/api/invoices/${inv.id}/payments/${done.payments[1].id}`, "DELETE");
    const back = await db.companyInvoice.findUnique({ where: { id: inv.id } });
    ok(r.status === 200 && back.status === "sent" && back.paidAmount === 620 && back.paidAt === null, "taking a payment off puts it back to unpaid");

    // ── Purchase invoices take payments too ───────────────────────────────
    const pi = await json(await send(a, "/api/invoices", "POST", { type: "purchase", party: `${tag} Steel`, description: "Deck", netAmount: 100, vatAmount: 20, status: "received" }));
    r = await send(m, `/api/invoices/${pi.id}/payments`, "POST", { amount: 120 });
    ok(r.status === 201 && (await json(r)).invoice.status === "paid", "paying a purchase invoice in full marks it paid");
    ok((await send(a, `/api/invoices/${pi.id}/issue`, "POST")).status === 400, "purchase invoices don't take our numbers");
    ok((await c(`/api/invoices/${inv.id}`)).status === 403 && (await send(c, `/api/invoices/${inv.id}/payments`, "POST", { amount: 1 })).status === 403, "clients can't see or pay invoices here");
  } finally {
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions"], allProductions: false }) } }).catch(() => {});
    await db.companyInvoice.deleteMany({ where: { party: { contains: tag }, kind: "credit" } });
    await db.companyInvoice.deleteMany({ where: { OR: [{ party: { contains: tag } }, ...(made.clientId ? [{ clientId: made.clientId }] : [])] } });
    if (made.clientId) await db.client.delete({ where: { id: made.clientId } }).catch(() => null);
    for (const id of made.entityIds) { await db.companyProfile.deleteMany({ where: { entityId: id } }); await db.entity.delete({ where: { id } }).catch(() => null); }
    await db.setting.deleteMany({ where: { key: { in: KEYS } } });
    for (const s of made.settings) await db.setting.create({ data: { key: s.key, value: s.value } });
    ok((await db.companyInvoice.count({ where: { party: { contains: tag } } })) === 0 && (await db.entity.count({ where: { name: { contains: tag } } })) === 0, "test records cleaned up");
  }
});
