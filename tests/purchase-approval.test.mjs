import { run } from "./lib.mjs";

// Purchase approval (6 Dec 2026): every supplier invoice filed from the inboxes lands on Purchase
// invoices waiting for its budget owner (who raised the PO, the job's PM, the show's team), then
// Finance. Owners approve or query; Finance can send a queried one back or pass it to someone else.
// No mailbox or Claude is touched: emailed invoice rows are made directly.
export default () => run("purchase-approval", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const a = await login(admin.email), f = await login(free.email), m = await login(member.email);
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: JSON.stringify(body) });
  const made = { inv: [], ci: [], entity: null, job: null, po: null, prod: null };
  const pdf = Buffer.from("%PDF-1.4\n% purchase approval test\n").toString("base64");
  const mk = (over) => db.emailedInvoice.create({ data: { mailbox: "workshop", messageId: `pa-test-${Math.random()}`, attachmentName: "inv.pdf", receivedAt: new Date(), name: "inv.pdf", mime: "application/pdf", size: 30, file: pdf, ...over } });
  const billOf = async id => (await db.emailedInvoice.findUnique({ where: { id }, include: { companyInvoice: true } })).companyInvoice;
  let ENT = null;
  try {
    ENT = (await db.entity.create({ data: { name: `ZZ Filing Co ${Math.random().toString(36).slice(2, 8)}`, slug: `zz-filing-${Math.random().toString(36).slice(2, 8)}` }, select: { id: true } })).id; // filing needs a company (10 Dec 2026)
    // ── Filed on a PO: its raiser approves it ────────────────────────────────
    made.entity = await db.entity.create({ data: { name: "PA test workshop", slug: "pa-test-shop" } });
    made.job = await db.job.create({ data: { number: "J-2099-961", title: "PA test build", jobType: "workshop", entityId: made.entity.id } });
    made.po = await db.purchaseOrder.create({ data: { number: "PO-2099-961", entityId: made.entity.id, jobId: made.job.id, supplierName: "PA Test Timber", status: "ordered", raisedById: member.id, lines: { create: [{ description: "Ply", quantity: 10, unit: "sheets", unitCost: 40 }] } } });
    const e1 = await mk({ supplier: "PA Test Timber", invoiceNumber: "PA-1", net: 400, vat: 80, gross: 480 });
    made.inv.push(e1.id);
    let r = await send(a, `/api/emailed-invoices/${e1.id}/file-it`, "POST", { entityId: ENT, as: "po", purchaseOrderId: made.po.id });
    const b1 = await billOf(e1.id);
    if (b1) made.ci.push(b1.id);
    ok(r.status === 201 && b1?.type === "purchase" && b1.netAmount === 400 && b1.vatAmount === 80, "filing it on a PO puts it on Purchase invoices");
    ok(b1?.approval === "waiting" && b1.approverId === member.id && b1.purchaseOrderId === made.po.id && b1.jobId === made.job.id, "waiting for whoever raised the PO");
    ok(b1?.forWhat?.includes("PO-2099-961"), "it says what it's for");
    const n1 = await db.notification.findFirst({ where: { userId: member.id, link: "/approve-invoices", title: { contains: "PA Test Timber" } } });
    ok(!!n1, "the PO's raiser is told it needs approving");

    // ── Who sees what ────────────────────────────────────────────────────────
    ok((await f("/api/invoice-approvals")).status === 403, "a freelancer can't see invoices to approve");
    let d = await json(await m("/api/invoice-approvals"));
    const mine = d.invoices?.find(i => i.id === b1?.id);
    ok(d.finance === false && !!mine && mine.gross === 480 && mine.file?.name === "inv.pdf", "staff without Finance see the invoices waiting on them");
    ok((await m(`/api/invoice-approvals/${b1?.id}/file`)).status === 200, "and can open the supplier's invoice");
    ok((await f(`/api/invoice-approvals/${b1?.id}/file`)).status === 403, "a freelancer can't");
    d = await json(await a("/api/invoice-approvals"));
    ok(d.finance === true && !d.invoices?.some(i => i.id === b1?.id), "Finance's own list leaves out invoices someone else owns");
    d = await json(await a("/api/invoice-approvals?all=1"));
    ok(d.invoices?.find(i => i.id === b1?.id)?.whoApproves === "test-member", "everyone's shows it, with who approves it");
    d = await json(await m("/api/invoice-approvals?all=1"));
    ok(d.invoices?.some(i => i.id === b1?.id) && d.invoices.every(i => i.whoApproves === "test-member" || i.whoApproves.endsWith("'s team")), "all=1 does nothing without Finance");
    d = await json(await a("/api/invoices/search?type=purchase&status=approval"));
    ok(d.items?.some(i => i.id === b1?.id && i.approver?.name === "test-member"), "Finance can filter Purchase invoices to those waiting approval");

    // ── Query, send back, approve ────────────────────────────────────────────
    ok((await send(m, `/api/invoice-approvals/${b1?.id}`, "POST", { action: "query" })).status === 400, "a query needs a note");
    r = await send(m, `/api/invoice-approvals/${b1?.id}`, "POST", { action: "query", note: "Only 8 sheets came" });
    d = await json(r);
    ok(r.status === 200 && d.approval === "queried" && d.approvalNote === "Only 8 sheets came", "the owner can query it with a note");
    ok(!!(await db.notification.findFirst({ where: { userId: admin.id, kind: "invoice_queried", body: { contains: "Only 8 sheets came" } } })), "Finance is told about the query");
    ok((await send(m, `/api/invoice-approvals/${b1?.id}`, "POST", { action: "again" })).status === 403, "only Finance can send a query back");
    r = await send(a, `/api/invoice-approvals/${b1?.id}`, "POST", { action: "again", note: "Credit note asked for" });
    d = await json(r);
    ok(r.status === 200 && d.approval === "waiting" && d.approvalNote === "Credit note asked for", "Finance sends it back with an answer");
    ok((await send(a, `/api/invoice-approvals/${b1?.id}`, "POST", { action: "pass", userId: free.id })).status === 400, "it can't be passed to a freelancer");
    r = await send(m, `/api/invoice-approvals/${b1?.id}`, "POST", { action: "approve" });
    d = await json(r);
    ok(r.status === 200 && d.approval === "approved" && d.approvedById === member.id && !!d.approvedAt, "the owner approves it");
    ok((await send(m, `/api/invoice-approvals/${b1?.id}`, "POST", { action: "approve" })).status === 409, "it can't be approved twice");
    d = await json(await m("/api/invoice-approvals?show=done"));
    ok(d.invoices?.some(i => i.id === b1?.id && i.approvedBy === "test-member"), "it shows under approved");

    // ── An overhead: nobody named, so Finance approves it ────────────────────
    const e2 = await mk({ mailbox: "finance", supplier: "PA Test Power", invoiceNumber: "PA-2", net: 100, vat: 20, gross: 120 });
    made.inv.push(e2.id);
    await send(a, `/api/emailed-invoices/${e2.id}/file-it`, "POST", { entityId: ENT, as: "overhead" });
    const b2 = await billOf(e2.id);
    if (b2) made.ci.push(b2.id);
    ok(b2?.approval === "waiting" && b2.approverId === null && b2.approveProductionId === null, "an overhead waits on Finance");
    d = await json(await a("/api/invoice-approvals"));
    ok(d.invoices?.some(i => i.id === b2?.id && i.whoApproves === "Finance"), "it's on Finance's own list");
    ok((await send(m, `/api/invoice-approvals/${b2?.id}`, "POST", { action: "approve" })).status === 403, "other staff can't approve it");
    ok((await m(`/api/invoice-approvals/${b2?.id}/file`)).status === 403, "or open it");
    r = await send(a, `/api/invoice-approvals/${b2?.id}`, "POST", { action: "pass", userId: member.id });
    ok(r.status === 200 && (await json(r)).approverId === member.id, "Finance can ask someone else to approve it");
    d = await json(await m("/api/invoice-approvals"));
    ok(d.invoices?.some(i => i.id === b2?.id), "and then it's on their list");

    // ── A show budget: the show's team approves it, and the spend item is signed off ──
    made.prod = await db.production.create({ data: { name: "PA test show", type: "play", status: "planning" } });
    await db.productionTeam.create({ data: { productionId: made.prod.id, userId: member.id } });
    const line = await db.budgetLine.create({ data: { productionId: made.prod.id, department: "LX", description: "Hire", budgeted: 1000 } });
    const exp = await db.expense.create({ data: { budgetLineId: line.id, description: "PA moving lights" } });
    const e3 = await mk({ mailbox: "project", supplier: "PA Test Lighting", invoiceNumber: "PA-3", net: 200, vat: 40, gross: 240 });
    made.inv.push(e3.id);
    r = await send(a, `/api/emailed-invoices/${e3.id}/file-it`, "POST", { entityId: ENT, as: "budget", expenseId: exp.id });
    const b3 = await billOf(e3.id);
    if (b3) made.ci.push(b3.id);
    ok(r.status === 201 && b3?.approval === "waiting" && b3.approveProductionId === made.prod.id && b3.expenseId === exp.id && b3.productionId === made.prod.id, "a show-budget invoice waits on the show's team");
    d = await json(await m("/api/invoice-approvals"));
    ok(d.invoices?.find(i => i.id === b3?.id)?.whoApproves === "PA test show's team", "the team sees it, named as the show's team");
    r = await send(m, `/api/invoice-approvals/${b3?.id}`, "POST", { action: "approve", note: "All arrived" });
    const ex = await db.expense.findUnique({ where: { id: exp.id } });
    ok(r.status === 200 && ex.approvedBy === "test-member" && ex.approvalMethod === "Hub invoice approval" && !!ex.approvedDate, "approving it signs off the spend item");
    r = await send(a, `/api/invoices/${b3?.id}/payments`, "POST", { amount: 240, paidOn: new Date().toISOString().slice(0, 10), method: "bank" });
    ok(r.status === 201 || r.status === 200, "Finance records the payment");
    ok((await db.expense.findUnique({ where: { id: exp.id } })).issuedForPayment === true, "paying it in full ticks the spend item paid");

    // ── Typed in by Finance: already approved ────────────────────────────────
    r = await send(a, "/api/invoices", "POST", { type: "purchase", party: "PA Test Typed", description: "Typed in", netAmount: 50, vatAmount: 10, status: "received" });
    d = await json(r);
    if (d?.id) made.ci.push(d.id);
    const typed = d?.id ? await db.companyInvoice.findUnique({ where: { id: d.id } }) : null;
    ok(typed?.approval === "approved" && typed.approvedById === admin.id, "a purchase invoice Finance types in is approved already");
    d = await json(await a("/api/invoices/search?type=purchase&status=approval"));
    ok(!d.items?.some(i => i.id === typed?.id || i.id === b1?.id), "approved ones aren't on the waiting filter");
  } finally {
    const bills = await db.emailedInvoice.findMany({ where: { id: { in: made.inv }, companyInvoiceId: { not: null } }, select: { companyInvoiceId: true } });
    made.ci.push(...bills.map(b => b.companyInvoiceId));
    await db.notification.deleteMany({ where: { title: { contains: "PA Test" } } });
    await db.notification.deleteMany({ where: { body: { contains: "Only 8 sheets came" } } });
    await db.emailedInvoice.deleteMany({ where: { id: { in: made.inv } } });
    const ids = [...new Set(made.ci)];
    if (ids.length) { await db.invoicePayment.deleteMany({ where: { invoiceId: { in: ids } } }); await db.companyInvoice.deleteMany({ where: { id: { in: ids } } }); }
    if (made.job) await db.jobCost.deleteMany({ where: { jobId: made.job.id } });
    if (made.po) { await db.purchaseOrderLine.deleteMany({ where: { poId: made.po.id } }); await db.purchaseOrder.delete({ where: { id: made.po.id } }); }
    if (made.job) await db.job.delete({ where: { id: made.job.id } });
    if (made.entity) await db.entity.delete({ where: { id: made.entity.id } });
    if (made.prod) await db.production.delete({ where: { id: made.prod.id } });
    if (ENT) await db.entity.delete({ where: { id: ENT } }).catch(() => {});
  }
});
