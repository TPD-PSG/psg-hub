import { run } from "./lib.mjs";

// Emailed invoices (5 Dec 2026): invoices from finance@, project.invoices@ and workshop.invoices@ wait
// on Finance until someone checks and files them: overheads, a workshop PO (and its job's costs), a
// job, or a show budget. No mailbox or Claude is touched here: rows are made directly.
export default () => run("emailed-invoices", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const a = await login(admin.email), f = await login(free.email), m = await login(member.email);
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: JSON.stringify(body) });
  const made = { inv: [], ci: [], po: null, job: null, entity: null, prod: null };
  try {
    // ── The rules, on their own ──────────────────────────────────────────────
    const R = await import("../lib/invoiceInbox.ts");
    ok(R.mailboxesOn({}).length === 0, "no addresses set: no mailbox is read");
    const on = R.mailboxesOn({ FINANCE_INVOICES_MAILBOX: "finance@example.test", WORKSHOP_INVOICES_MAILBOX: "not an address" });
    ok(on.length === 1 && on[0].key === "finance" && on[0].address === "finance@example.test", "only mailboxes with a real address are switched on");
    ok(R.isInvoiceAttachment({ name: "INV-22.pdf", contentType: "application/pdf", size: 50_000 }), "a PDF is an invoice to read");
    ok(R.isInvoiceAttachment({ name: "scan.PDF", contentType: "application/octet-stream", size: 50_000 }), "a PDF sent as octet-stream still counts");
    ok(!R.isInvoiceAttachment({ name: "logo.png", contentType: "image/png", size: 8_000, isInline: true }), "a signature logo isn't");
    ok(!R.isInvoiceAttachment({ name: "photo.png", contentType: "image/png", size: 8_000 }), "a tiny picture isn't");
    ok(R.isInvoiceAttachment({ name: "photo.jpg", contentType: "image/jpeg", size: 400_000 }), "a photo of an invoice is");
    ok(!R.isInvoiceAttachment({ name: "terms.docx", contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", size: 50_000 }), "a Word file isn't");
    ok(R.normPo("po 2026/412") === "PO-2026-412" && R.normPo("PO2026-0412") === "PO-2026-412" && R.normPo("Your ref PO-2027-77") === "PO-2027-077", "PO numbers are written our way");
    ok(R.normPo("ABC123") === "ABC123" && R.normPo("") === null, "other references are kept as they are");
    ok(R.defaultFileAs("finance") === "overhead" && R.defaultFileAs("project") === "budget" && R.defaultFileAs("workshop") === "po", "each mailbox files to its own place by default");
    ok(R.netOf({ gross: 120, vat: 20 }) === 100 && R.netOf({ net: 50 }) === 50 && R.netOf({}) === null, "net from net, or gross less VAT");
    const pos = [
      { id: 1, number: "PO-2026-400", supplier: "Timber Co Ltd", status: "ordered", jobId: 1, jobLabel: "J1", total: 300, invoiced: 0 },
      { id: 2, number: "PO-2026-401", supplier: "Timber Co", status: "approved", jobId: 1, jobLabel: "J1", total: 100, invoiced: 0 },
      { id: 3, number: "PO-2026-402", supplier: "Paint Place", status: "ordered", jobId: null, jobLabel: null, total: 100, invoiced: 0 },
      { id: 4, number: "PO-2026-403", supplier: "Timber Co", status: "cancelled", jobId: null, jobLabel: null, total: 100, invoiced: 0 },
    ];
    let picks = R.rankPos({ poNumber: "po 2026 402", supplier: "Timber Co", net: 100 }, pos);
    ok(picks[0]?.id === 3 && picks[0].why === "PO number on the invoice", "the PO number on the invoice comes first");
    ok(picks.slice(1).map(p => p.id).join() === "2,1", "then the same supplier's POs, closest in value first");
    ok(!picks.some(p => p.id === 4), "a cancelled PO is never offered");

    // ── Access ───────────────────────────────────────────────────────────────
    ok((await f("/api/emailed-invoices")).status === 403, "a freelancer can't see emailed invoices");
    ok((await m("/api/emailed-invoices")).status === 403, "staff without Finance can't either");
    ok((await f("/api/invoice-import", { method: "POST" })).status === 403, "a freelancer can't run the import");
    let r = await a("/api/invoice-import", { method: "POST" });
    let d = await json(r);
    ok(r.status === 200 && d.off === true, "with no mailbox set the import does nothing");

    // ── The waiting list ─────────────────────────────────────────────────────
    const pdf = Buffer.from("%PDF-1.4\n% emailed invoice test\n").toString("base64");
    const mk = (over) => db.emailedInvoice.create({ data: { mailbox: "finance", messageId: `test-${Math.random()}`, attachmentName: "inv.pdf", receivedAt: new Date(), name: "inv.pdf", mime: "application/pdf", size: 30, file: pdf, ...over } });
    const ov = await mk({ supplier: "EI Test Power Co", invoiceNumber: "EI-100", net: 100, vat: 20, gross: 120, summary: "Electricity, November" });
    made.inv.push(ov.id);
    r = await a("/api/emailed-invoices");
    d = await json(r);
    ok(r.status === 200 && d.invoices.some(i => i.id === ov.id) && d.mailboxes.find(b => b.key === "finance")?.waiting >= 1, "it waits on the list, counted under its mailbox");
    r = await a(`/api/emailed-invoices/${ov.id}/file`);
    ok(r.status === 200 && (r.headers.get("content-type") ?? "").includes("pdf") && (await r.text()).startsWith("%PDF"), "the PDF can be viewed");
    ok((await send(a, `/api/emailed-invoices/${ov.id}`, "PATCH", { gross: "lots" })).status === 400, "a total has to be an amount");
    r = await send(a, `/api/emailed-invoices/${ov.id}`, "PATCH", { gross: "£1,200.00", net: 1000, vat: 200, poNumber: "po 2026/9" });
    d = await json(r);
    ok(r.status === 200 && d.invoice.gross === 1200 && d.invoice.poNumber === "PO-2026-009", "what was read can be corrected");
    ok((await send(a, `/api/emailed-invoices/${ov.id}/file-it`, "POST", { as: "nowhere" })).status === 400, "it has to go somewhere real");

    // Overheads: onto Purchase invoices
    r = await send(a, `/api/emailed-invoices/${ov.id}/file-it`, "POST", { as: "overhead" });
    d = await json(r);
    const filedOv = await db.emailedInvoice.findUnique({ where: { id: ov.id }, include: { companyInvoice: true } });
    if (filedOv?.companyInvoiceId) made.ci.push(filedOv.companyInvoiceId);
    ok(r.status === 201 && filedOv.status === "filed" && filedOv.filedAs === "overhead", "an overhead is filed");
    ok(filedOv.companyInvoice?.type === "purchase" && filedOv.companyInvoice.netAmount === 1000 && filedOv.companyInvoice.vatAmount === 200 && filedOv.companyInvoice.party === "EI Test Power Co" && filedOv.companyInvoice.status === "received", "it's on Purchase invoices with its amounts");
    ok((await send(a, `/api/emailed-invoices/${ov.id}/file-it`, "POST", { as: "overhead" })).status === 409, "it can't be filed twice");
    ok((await send(a, `/api/emailed-invoices/${ov.id}`, "PATCH", { gross: 5 })).status === 400, "a filed invoice can't be changed here");

    // The same invoice again from the same supplier: warned, then allowed
    const again = await mk({ supplier: "EI Test Power Co Ltd", invoiceNumber: "ei-100", net: 1000, vat: 200, gross: 1200 });
    made.inv.push(again.id);
    r = await send(a, `/api/emailed-invoices/${again.id}/file-it`, "POST", { as: "overhead" });
    d = await json(r);
    ok(r.status === 409 && d.duplicate === true, "the same invoice number from the same supplier is warned about");
    r = await send(a, `/api/emailed-invoices/${again.id}/file-it`, "POST", { as: "overhead", confirmDuplicate: true });
    const ag = await db.emailedInvoice.findUnique({ where: { id: again.id } });
    if (ag?.companyInvoiceId) made.ci.push(ag.companyInvoiceId);
    ok(r.status === 201, "and can still be filed when confirmed");

    // Workshop: against a PO, and onto its job's costs
    made.entity = await db.entity.create({ data: { name: "EI test workshop", slug: "ei-test-shop", hasSpace: true } });
    made.job = await db.job.create({ data: { number: "J-2099-951", title: "EI test build", jobType: "workshop", entityId: made.entity.id } });
    made.po = await db.purchaseOrder.create({ data: { number: "PO-2099-951", entityId: made.entity.id, jobId: made.job.id, supplierName: "EI Test Timber", status: "ordered", lines: { create: [{ description: "Ply", quantity: 10, unit: "sheets", unitCost: 40 }] } } });
    const wk = await mk({ mailbox: "workshop", supplier: "EI Test Timber Ltd", invoiceNumber: "T-55", poNumber: "PO-2099-951", net: 400, vat: 80, gross: 480 });
    made.inv.push(wk.id);
    d = await json(await a(`/api/emailed-invoices/${wk.id}`));
    ok(d.suggestedPos?.[0]?.id === made.po.id && d.suggestedPos[0].total === 400, "its PO is suggested first, with the PO's value");
    ok((await send(a, `/api/emailed-invoices/${wk.id}/file-it`, "POST", { as: "po" })).status === 400, "filing on a PO needs the PO");
    r = await send(a, `/api/emailed-invoices/${wk.id}/file-it`, "POST", { as: "po", purchaseOrderId: made.po.id });
    const fw = await db.emailedInvoice.findUnique({ where: { id: wk.id }, include: { jobCost: true } });
    ok(r.status === 201 && fw.purchaseOrderId === made.po.id, "it's filed against the PO");
    ok(fw.jobCost?.jobId === made.job.id && fw.jobCost.amount === 400 && fw.jobCost.description.includes("PO-2099-951"), "its net is on the job's costs");
    d = await json(await a(`/api/emailed-invoices/${again.id}`));
    ok(d.pos.find(p => p.id === made.po.id)?.invoiced === 400, "the PO shows what's been invoiced on it");
    d = await json(await a("/api/spaces/ei-test-shop/materials"));
    const mpo = d.pos?.find(p => p.id === made.po.id);
    ok(mpo?.emailedInvoices?.length === 1 && mpo.emailedInvoices[0].invoiceNumber === "T-55", "the workshop's PO list shows the invoice filed on it");

    // A job without a PO
    const jb = await mk({ mailbox: "workshop", supplier: "EI Test Courier", invoiceNumber: "C-1", gross: 60, vat: 10 });
    made.inv.push(jb.id);
    ok((await send(a, `/api/emailed-invoices/${jb.id}/file-it`, "POST", { as: "job" })).status === 400, "filing on a job needs the job");
    r = await send(a, `/api/emailed-invoices/${jb.id}/file-it`, "POST", { as: "job", jobId: made.job.id });
    const fj = await db.emailedInvoice.findUnique({ where: { id: jb.id }, include: { jobCost: true } });
    ok(r.status === 201 && fj.jobCost?.amount === 50, "a job's cost is the net (gross less VAT)");

    // A show budget: recorded after the matcher has filed it on a spend item
    made.prod = await db.production.create({ data: { name: "EI test show", type: "play", status: "planning" } });
    const line = await db.budgetLine.create({ data: { productionId: made.prod.id, department: "LX", description: "Hire", budgeted: 1000 } });
    const exp = await db.expense.create({ data: { budgetLineId: line.id, description: "Moving lights" } });
    const pj = await mk({ mailbox: "project", supplier: "EI Test Lighting", invoiceNumber: "L-9", gross: 240 });
    made.inv.push(pj.id);
    ok((await send(a, `/api/emailed-invoices/${pj.id}/file-it`, "POST", { as: "budget" })).status === 400, "a show budget filing needs the spend item");
    r = await send(a, `/api/emailed-invoices/${pj.id}/file-it`, "POST", { as: "budget", expenseId: exp.id });
    d = await json(r);
    ok(r.status === 201 && d.invoice.filedNote === "EI test show › LX: Hire › Moving lights", "it records which show, line and item it went on");

    // Setting aside, and putting back
    const st = await mk({ supplier: "EI Test Statement Co", gross: 10 });
    made.inv.push(st.id);
    ok((await send(a, `/api/emailed-invoices/${st.id}`, "PATCH", { action: "set_aside" })).status === 400, "setting aside needs a reason");
    r = await send(a, `/api/emailed-invoices/${st.id}`, "PATCH", { action: "set_aside", reason: "A statement, not an invoice" });
    d = await json(r);
    ok(r.status === 200 && d.invoice.status === "set_aside", "it can be set aside with a reason");
    d = await json(await a("/api/emailed-invoices?status=done"));
    ok(d.invoices.some(i => i.id === st.id) && d.invoices.some(i => i.id === ov.id) && !d.invoices.some(i => i.status === "waiting"), "filed and set-aside invoices show under done");
    r = await send(a, `/api/emailed-invoices/${st.id}`, "PATCH", { action: "back" });
    ok(r.status === 200 && (await json(r)).invoice.status === "waiting", "and put back on the waiting list");
  } finally {
    await db.emailedInvoice.deleteMany({ where: { id: { in: made.inv } } });
    if (made.ci.length) await db.companyInvoice.deleteMany({ where: { id: { in: made.ci } } });
    if (made.job) await db.jobCost.deleteMany({ where: { jobId: made.job.id } });
    if (made.po) { await db.purchaseOrderLine.deleteMany({ where: { poId: made.po.id } }); await db.purchaseOrder.delete({ where: { id: made.po.id } }); }
    if (made.job) await db.job.delete({ where: { id: made.job.id } });
    if (made.entity) await db.entity.delete({ where: { id: made.entity.id } });
    if (made.prod) await db.production.delete({ where: { id: made.prod.id } });
  }
});
